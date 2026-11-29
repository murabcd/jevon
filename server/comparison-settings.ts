import { randomUUID } from "node:crypto";
import { chmod, readFile, rename, unlink, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
	type ComparisonSettingsResponse,
	type ComparisonUpdate,
	comparisonUpdateSchema,
} from "../src/lib/comparison-settings.ts";
import { type ComparisonSetup, configureComparison } from "./comparison.ts";

export class ComparisonSettingsStore {
	private readonly file: string;
	constructor(file: string) {
		this.file = file;
	}

	async read(): Promise<ComparisonUpdate | null> {
		try {
			return comparisonUpdateSchema.parse(
				JSON.parse(await readFile(this.file, "utf8")),
			);
		} catch (error) {
			if (error instanceof Error && "code" in error && error.code === "ENOENT")
				return null;
			throw new Error("Could not read comparison settings.");
		}
	}

	async resolve(): Promise<ComparisonSetup> {
		try {
			return configureComparison(await this.read());
		} catch {
			return { state: "invalid", error: "Could not read comparison settings." };
		}
	}

	async save(value: unknown): Promise<void> {
		const update = comparisonUpdateSchema.parse(value);
		const previous = await this.read();
		const sameEndpoint =
			update.provider === previous?.provider &&
			update.baseUrl === previous.baseUrl;
		const settings = {
			...update,
			apiKey: update.apiKey ?? (sameEndpoint ? previous?.apiKey : ""),
		};
		const setup = configureComparison(settings);
		if (setup.state === "invalid") throw new Error(setup.error);
		const temporary = `${this.file}.${randomUUID()}.local`;
		try {
			await writeFile(temporary, JSON.stringify(settings), { mode: 0o600 });
			await chmod(temporary, 0o600);
			await rename(temporary, this.file);
		} finally {
			await unlink(temporary).catch(() => {});
		}
	}
}

function localRequest(req: IncomingMessage): boolean {
	try {
		const host = new URL(`http://${req.headers.host}`).hostname;
		return (
			["localhost", "127.0.0.1", "[::1]"].includes(host) &&
			["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
				req.socket.remoteAddress ?? "",
			)
		);
	} catch {
		return false;
	}
}

function sameOrigin(req: IncomingMessage): boolean {
	const origin = req.headers.origin;
	if (!origin || req.headers["sec-fetch-site"] === "cross-site") return false;
	try {
		const url = new URL(origin);
		return (
			url.host === req.headers.host &&
			["http:", "https:"].includes(url.protocol)
		);
	} catch {
		return false;
	}
}

export async function handleComparisonSettings(
	req: IncomingMessage,
	res: ServerResponse,
	store: ComparisonSettingsStore,
): Promise<void> {
	const send = (code: number, body: unknown) => {
		res.writeHead(code, {
			"Content-Type": "application/json",
			"Cache-Control": "no-store",
		});
		res.end(JSON.stringify(body));
	};
	if (!localRequest(req)) {
		const body: ComparisonSettingsResponse = {
			editable: false,
			settings: null,
		};
		send(req.method === "GET" ? 200 : 403, body);
		return;
	}
	if (req.method === "PUT") {
		if (!sameOrigin(req)) {
			send(403, { error: "Open settings from the local app to save changes." });
			return;
		}
		let raw = "";
		try {
			for await (const chunk of req) {
				raw += chunk;
				if (Buffer.byteLength(raw) > 16_384)
					throw new Error("Settings are too large.");
			}
			await store.save(JSON.parse(raw));
		} catch (error) {
			send(400, {
				error:
					error instanceof SyntaxError
						? "Settings must be valid JSON."
						: error instanceof Error && !("code" in error)
							? error.message
							: "Could not save comparison settings.",
			});
			return;
		}
	} else if (req.method !== "GET") {
		send(405, { error: "Method not allowed" });
		return;
	}
	const settings = await store.read();

	const body: ComparisonSettingsResponse = {
		editable: true,
		settings: settings
			? {
					provider: settings.provider,
					name: settings.name,
					baseUrl: settings.baseUrl,
					model: settings.model,
					hasApiKey: Boolean(settings.apiKey),
				}
			: null,
	};
	send(200, body);
}
