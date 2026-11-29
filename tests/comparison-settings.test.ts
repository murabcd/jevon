import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	ComparisonSettingsStore,
	handleComparisonSettings,
} from "../server/comparison-settings";

let folder: string;
let url: string;
let store: ComparisonSettingsStore;
const api = createServer((req, res) => {
	void handleComparisonSettings(req, res, store).catch(() =>
		res.writeHead(500).end(),
	);
});
beforeAll(async () => {
	folder = await mkdtemp(join(tmpdir(), "jevon-settings-"));
	store = new ComparisonSettingsStore(join(folder, "settings.local"));
	await new Promise<void>((resolve) => api.listen(0, "127.0.0.1", resolve));
	const address = api.address();
	if (!address || typeof address === "string")
		throw new Error("Missing address");
	url = `http://127.0.0.1:${address.port}`;
});
beforeEach(async () => {
	await rm(join(folder, "settings.local"), { force: true });
});
afterAll(async () => {
	api.closeAllConnections();
	await new Promise<void>((resolve) => api.close(() => resolve()));
	await rm(folder, { recursive: true });
});
const fields = {
	provider: "http",
	name: "Saved classifier",
	baseUrl: "http://127.0.0.1:8000/classify",
	model: "",
};
function put(body: unknown, origin = url) {
	return fetch(url, {
		method: "PUT",
		headers: { "Content-Type": "application/json", Origin: origin },
		body: JSON.stringify(body),
	});
}

test("new installations have no comparison backend until configured in the UI", async () => {
	const empty = new ComparisonSettingsStore(join(folder, "empty.local"));
	expect(await empty.resolve()).toEqual({ state: "disabled" });
	expect(await empty.read()).toBeNull();
});

test("settings API exposes configuration without exposing its API key", async () => {
	await store.save({ ...fields, apiKey: "saved-secret" });
	const response = await fetch(url);
	const raw = await response.text();
	expect(raw).not.toContain("saved-secret");
	expect(JSON.parse(raw)).toMatchObject({
		editable: true,
		settings: {
			provider: "http",
			hasApiKey: true,
			name: "Saved classifier",
		},
	});
});

test("rejects cross-origin writes and DNS rebinding hostnames", async () => {
	await store.save({ ...fields, apiKey: "saved-secret" });
	expect((await put(fields, "https://unrelated.example")).status).toBe(403);
	const rebound = await fetch(url, {
		method: "PUT",
		headers: { Host: "unrelated.example", Origin: "http://unrelated.example" },
		body: JSON.stringify(fields),
	});
	expect(rebound.status).toBe(403);
	expect((await store.resolve()).state).toBe("ready");
});

test("validates before saving and persists the same-endpoint key privately across restarts", async () => {
	await store.save({ ...fields, apiKey: "saved-secret" });
	expect((await put({ ...fields, baseUrl: "file:///private" })).status).toBe(
		400,
	);
	const response = await put(fields);
	expect(response.status).toBe(200);
	expect(await response.text()).not.toContain("saved-secret");
	expect((await stat(join(folder, "settings.local"))).mode & 0o777).toBe(0o600);
	const restarted = new ComparisonSettingsStore(join(folder, "settings.local"));
	expect(await restarted.read()).toMatchObject({
		...fields,
		apiKey: "saved-secret",
	});
});

test("does not reuse credentials for another endpoint and supports explicit removal", async () => {
	await store.save({ ...fields, apiKey: "saved-secret" });
	const changed = { ...fields, baseUrl: "http://127.0.0.1:8001/classify" };
	expect((await put(changed)).status).toBe(200);
	expect((await store.read()).apiKey).toBe("");
	expect((await put({ ...changed, apiKey: "new-secret" })).status).toBe(200);
	expect((await put({ ...changed, apiKey: "" })).status).toBe(200);
	expect((await store.read()).apiKey).toBe("");
});

test("rejects incomplete model settings and the removed disabled backend", async () => {
	expect(
		(
			await put({
				...fields,
				provider: "openai-compatible",
				model: "",
				apiKey: "",
			})
		).status,
	).toBe(400);
	expect((await put({ ...fields, provider: "disabled" })).status).toBe(400);
});

test("malformed JSON cannot echo a submitted key and corrupt settings stay an optional failure", async () => {
	const response = await fetch(url, {
		method: "PUT",
		headers: { Origin: url },
		body: '{"apiKey":"sensitive-value" invalid}',
	});
	expect(response.status).toBe(400);
	expect(await response.text()).not.toContain("sensitive-value");
	const corruptPath = join(folder, "corrupt.local");
	await writeFile(corruptPath, "invalid json");
	expect(await new ComparisonSettingsStore(corruptPath).resolve()).toEqual({
		state: "invalid",
		error: "Could not read comparison settings.",
	});
});
