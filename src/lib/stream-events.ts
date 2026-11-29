export type StreamEvent =
	| {
			type: "result";
			index: number;
			category: string;
			confidence?: number;
			costUsd?: number;
			latencyMs?: number;
	  }
	| { type: "error"; index: number; message: string }
	| { type: "done" };

export function parseStreamEvent(line: string): StreamEvent {
	const event: unknown = JSON.parse(line);
	if (typeof event !== "object" || event === null || !("type" in event)) {
		throw new Error("The API returned an invalid classification event");
	}
	if (event.type === "done") return { type: "done" };
	if (
		!("index" in event) ||
		typeof event.index !== "number" ||
		!Number.isInteger(event.index)
	) {
		throw new Error("The API returned an invalid classification event");
	}
	if (
		event.type === "error" &&
		"message" in event &&
		typeof event.message === "string"
	) {
		return { type: "error", index: event.index, message: event.message };
	}
	if (
		event.type === "result" &&
		"category" in event &&
		typeof event.category === "string"
	) {
		const confidence =
			"confidence" in event && typeof event.confidence === "number"
				? event.confidence
				: undefined;
		const costUsd =
			"costUsd" in event &&
			typeof event.costUsd === "number" &&
			Number.isFinite(event.costUsd) &&
			event.costUsd >= 0
				? event.costUsd
				: undefined;
		return {
			type: "result",
			index: event.index,
			category: event.category,
			confidence,
			costUsd,
			latencyMs:
				"latencyMs" in event &&
				typeof event.latencyMs === "number" &&
				Number.isFinite(event.latencyMs) &&
				event.latencyMs >= 0
					? event.latencyMs
					: undefined,
		};
	}
	throw new Error("The API returned an invalid classification event");
}

export async function* readClassificationStream(
	response: Response,
	{
		rowCount,
		categories,
	}: { rowCount: number; categories: ReadonlySet<string> },
): AsyncGenerator<Exclude<StreamEvent, { type: "done" }>> {
	if (!response.ok) {
		const body: unknown = await response.json().catch(() => null);
		throw new Error(
			typeof body === "object" &&
				body !== null &&
				"error" in body &&
				typeof body.error === "string"
				? body.error
				: `API returned ${response.status}`,
		);
	}
	if (!response.body) throw new Error("The API did not return a result stream");
	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	const seen = new Set<number>();
	let buffer = "";
	let finished = false;
	function accept(line: string) {
		const event = parseStreamEvent(line);
		if (finished) throw new Error("The API returned events after completion");
		if (event.type === "done") {
			finished = true;
			return null;
		}
		if (event.index < 0 || event.index >= rowCount || seen.has(event.index))
			throw new Error("The result stream contains an invalid row index");
		if (event.type === "result" && !categories.has(event.category))
			throw new Error("The result stream contains an unknown category");
		seen.add(event.index);
		return event;
	}
	try {
		while (true) {
			const { value, done } = await reader.read();
			buffer += decoder.decode(value, { stream: !done });
			const lines = buffer.split("\n");
			buffer = lines.pop() ?? "";
			for (const line of lines) {
				if (!line.trim()) continue;
				const event = accept(line);
				if (event) yield event;
			}
			if (done) break;
		}
		if (buffer.trim()) {
			const event = accept(buffer);
			if (event) yield event;
		}
		if (!finished || seen.size !== rowCount)
			throw new Error("The result stream ended before all rows finished");
	} finally {
		await reader.cancel().catch(() => {});
		reader.releaseLock();
	}
}
