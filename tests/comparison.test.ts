import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createServer } from "node:http";
import { handleApi } from "../server/api";
import {
	type ComparisonSetup,
	comparisonStatus,
	configureComparison,
} from "../server/comparison";

const allowed = new Set(["Delivery", "Payment"]);
let vendorUrl = "";
let apiUrl = "";
let activeSetup: ComparisonSetup = { state: "disabled" };
let received: { path: string; authorization: string | null; body: unknown }[] =
	[];
let slowStarted = Promise.withResolvers<void>();
let releaseSlow = Promise.withResolvers<void>();
const vendor = Bun.serve({
	port: 0,
	async fetch(request) {
		const path = new URL(request.url).pathname;
		const body: unknown = await request.json();
		received.push({
			path,
			authorization: request.headers.get("Authorization"),
			body,
		});
		if (path === "/slow") {
			slowStarted.resolve();
			await releaseSlow.promise;
		}
		if (path === "/fail") return new Response("Unavailable", { status: 503 });
		if (path === "/unknown") return Response.json({ category: "Unknown" });
		if (path === "/invalid")
			return Response.json({ category: "Delivery", confidence: 2 });
		if (path === "/v1/chat/completions") {
			return Response.json({
				id: "test-completion",
				created: 1,
				model: "test-model",
				choices: [
					{
						index: 0,
						message: { role: "assistant", content: "Delivery" },
						finish_reason: "stop",
					},
				],
				usage: { prompt_tokens: 20, completion_tokens: 2, total_tokens: 22 },
			});
		}

		return Response.json({
			category: "Delivery",
			confidence: 0.85,
			costUsd: 0.002,
		});
	},
});

const api = createServer((request, response) => {
	void handleApi(request, response, {
		typesafeKey: "test-jev-key",
		comparison: activeSetup,
	}).catch(() => {
		response.writeHead(500).end();
	});
});

beforeAll(async () => {
	vendorUrl = `http://127.0.0.1:${vendor.port}`;
	await new Promise<void>((resolve) => api.listen(0, "127.0.0.1", resolve));
	const address = api.address();
	if (typeof address !== "object" || address === null)
		throw new Error("Missing test API address");
	apiUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
	await vendor.stop(true);
	api.closeAllConnections();
	await new Promise<void>((resolve, reject) =>
		api.close((error) => (error ? reject(error) : resolve())),
	);
});

function httpSetup(path = "/classify") {
	return configureComparison({
		model: "",
		provider: "http",
		name: "Reference classifier",
		baseUrl: `${vendorUrl}${path}`,
		apiKey: "test-comparison-secret",
	});
}

function ready(setup: ComparisonSetup) {
	if (setup.state !== "ready")
		throw new Error("Expected a ready comparison backend");
	return setup;
}

async function requestComparison(id: string) {
	return fetch(`${apiUrl}/api/classify-comparison`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			comparisonId: id,
			categories: [...allowed],
			rows: [
				{ sheetRow: 2, message: "Where is my order?" },
				{ sheetRow: 3, message: "How can I pay?" },
			],
		}),
	});
}

describe("comparison configuration", () => {
	test("Jev stays independent until a comparison provider is explicitly selected", async () => {
		activeSetup = configureComparison(null);
		expect(activeSetup).toEqual({ state: "disabled" });
		const status = await (await fetch(`${apiUrl}/api/status`)).json();
		expect(status.configured).toBe(true);
		expect(status.comparison).toEqual({ state: "disabled" });
		expect((await requestComparison("disabled")).status).toBe(503);
	});

	test("reports invalid optional configuration without disabling Jev", async () => {
		activeSetup = configureComparison({ provider: "http" });
		expect(activeSetup.state).toBe("invalid");
		const status = await (await fetch(`${apiUrl}/api/status`)).json();
		expect(status.configured).toBe(true);
		expect(status.comparison.state).toBe("invalid");
		expect(configureComparison({ provider: "unsupported" }).state).toBe(
			"invalid",
		);
		expect(
			configureComparison({
				provider: "http",
				baseUrl: "file:///tmp/private",
			}).state,
		).toBe("invalid");
	});

	test("publishes a stable backend identity and label without exposing credentials or endpoint", async () => {
		activeSetup = httpSetup();
		const statusResponse = await fetch(`${apiUrl}/api/status`);
		const raw = await statusResponse.text();
		expect(raw).not.toContain("test-comparison-secret");
		expect(raw).not.toContain(vendorUrl);
		const setup = ready(activeSetup);
		expect(comparisonStatus(setup)).toEqual({
			state: "ready",
			info: setup.info,
		});
		expect(setup.info.name).toBe("Reference classifier");
		expect(ready(httpSetup()).info.id).toBe(setup.info.id);
		expect(ready(httpSetup("/other")).info.id).not.toBe(setup.info.id);
		const rotated = ready(
			configureComparison({
				provider: "http",
				model: "",
				name: "Reference classifier",
				baseUrl: `${vendorUrl}/classify`,
				apiKey: "another-secret",
			}),
		);
		expect(rotated.info.id).not.toBe(setup.info.id);
	});
});

describe("comparison adapters over real local HTTP", () => {
	test("posts identical labels and message with server-only authentication", async () => {
		received = [];
		const backend = ready(httpSetup()).create(allowed);
		const result = await backend.classify(
			"Where is my order?",
			new AbortController().signal,
		);
		expect(result).toEqual({
			category: "Delivery",
			confidence: 0.85,
			costUsd: 0.002,
		});
		expect(received).toEqual([
			{
				path: "/classify",
				authorization: "Bearer test-comparison-secret",
				body: { message: "Where is my order?", categories: [...allowed] },
			},
		]);
	});

	test("uses an OpenAI-compatible chat model with the configured credentials", async () => {
		received = [];
		const setup = ready(
			configureComparison({
				provider: "openai-compatible",
				name: "",
				baseUrl: `${vendorUrl}/v1`,
				model: "test-model",
				apiKey: "test-model-secret",
			}),
		);
		expect(setup.info.name).toBe("test-model");
		expect(
			await setup
				.create(allowed)
				.classify("Where is my order?", new AbortController().signal),
		).toEqual({ category: "Delivery" });
		expect(received[0].path).toBe("/v1/chat/completions");
		expect(received[0].authorization).toBe("Bearer test-model-secret");
		expect(received[0].body).toMatchObject({
			model: "test-model",
			messages: [
				{
					role: "system",
					content: expect.stringContaining('"Delivery","Payment"'),
				},
				{ role: "user", content: "Where is my order?" },
			],
		});
	});

	test("rejects unknown labels, invalid confidence, HTTP errors, and aborted calls", async () => {
		await expect(
			ready(httpSetup("/unknown"))
				.create(allowed)
				.classify("Message", new AbortController().signal),
		).rejects.toThrow("unknown category");
		await expect(
			ready(httpSetup("/invalid"))
				.create(allowed)
				.classify("Message", new AbortController().signal),
		).rejects.toThrow("invalid classification");
		await expect(
			ready(httpSetup("/fail"))
				.create(allowed)
				.classify("Message", new AbortController().signal),
		).rejects.toThrow("HTTP 503");
		const controller = new AbortController();
		controller.abort();
		await expect(
			ready(httpSetup()).create(allowed).classify("Message", controller.signal),
		).rejects.toThrow();
	});

	test("aborts an HTTP classification already waiting for the upstream response", async () => {
		slowStarted = Promise.withResolvers<void>();
		releaseSlow = Promise.withResolvers<void>();
		const controller = new AbortController();
		const pending = ready(httpSetup("/slow"))
			.create(allowed)
			.classify("Message", controller.signal);
		await slowStarted.promise;
		controller.abort();
		try {
			await expect(pending).rejects.toThrow();
		} finally {
			releaseSlow.resolve();
		}
	});
});

describe("comparison streaming API", () => {
	test("streams normalized results for every row and a completion marker", async () => {
		activeSetup = httpSetup();
		const response = await requestComparison(ready(activeSetup).info.id);
		expect(response.status).toBe(200);
		const events = (await response.text())
			.trim()
			.split("\n")
			.map((line) => JSON.parse(line));
		expect(
			events
				.filter((event) => event.type === "result")
				.map((event) => event.index)
				.sort(),
		).toEqual([0, 1]);
		expect(events[0]).toMatchObject({
			type: "result",
			category: "Delivery",
			confidence: 0.85,
			costUsd: 0.002,
			latencyMs: expect.any(Number),
		});
		expect(events.at(-1)).toEqual({ type: "done" });
	});

	test("refuses changed backend identities before making any comparison call", async () => {
		activeSetup = httpSetup();
		received = [];
		expect((await requestComparison("previous-backend")).status).toBe(409);
		expect(received).toHaveLength(0);
	});

	test("streams per-row errors instead of accepting invalid classifier results", async () => {
		activeSetup = httpSetup("/unknown");
		const response = await requestComparison(ready(activeSetup).info.id);
		const events = (await response.text())
			.trim()
			.split("\n")
			.map((line) => JSON.parse(line));
		expect(events.filter((event) => event.type === "error")).toHaveLength(2);
		expect(events.at(-1)).toEqual({ type: "done" });
	});
});
