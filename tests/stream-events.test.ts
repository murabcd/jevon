import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	parseStreamEvent,
	readClassificationStream,
} from "../src/lib/stream-events";

describe("classification stream boundary", () => {
	it("accepts the three event shapes emitted by the API", () => {
		assert.deepEqual(
			parseStreamEvent(
				'{"type":"result","index":2,"category":"Delivery","confidence":0.9,"costUsd":0.000042,"latencyMs":12}',
			),
			{
				type: "result",
				index: 2,
				category: "Delivery",
				confidence: 0.9,
				costUsd: 0.000042,
				latencyMs: 12,
			},
		);
		assert.deepEqual(
			parseStreamEvent('{"type":"error","index":3,"message":"Timed out"}'),
			{
				type: "error",
				index: 3,
				message: "Timed out",
			},
		);
		assert.deepEqual(parseStreamEvent('{"type":"done"}'), { type: "done" });
	});

	it("rejects malformed results before they change counts", () => {
		assert.throws(
			() =>
				parseStreamEvent('{"type":"result","index":"2","category":"Delivery"}'),
			/invalid classification event/,
		);
		assert.throws(
			() => parseStreamEvent('{"type":"result","index":2}'),
			/invalid classification event/,
		);
		assert.deepEqual(
			parseStreamEvent(
				'{"type":"result","index":2,"category":"Delivery","costUsd":-1}',
			),
			{
				type: "result",
				index: 2,
				category: "Delivery",
				confidence: undefined,
				costUsd: undefined,
				latencyMs: undefined,
			},
		);
		assert.throws(
			() => parseStreamEvent('{"type":"unknown","index":2}'),
			/invalid classification event/,
		);
	});
});

async function collectStream(lines: string[], rowCount = 2) {
	const bytes = new TextEncoder().encode(lines.join("\n"));
	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			// Split at every byte, including inside multibyte category names.
			for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
			controller.close();
		},
	});
	const events = [];
	for await (const event of readClassificationStream(new Response(stream), {
		rowCount,
		categories: new Set(["Delivery", "Überweisung"]),
	}))
		events.push(event);
	return events;
}

describe("stream transport integrity", () => {
	it("decodes chunked UTF-8, out-of-order rows, and a final marker without a newline", async () => {
		const events = await collectStream([
			'{"type":"result","index":1,"category":"Überweisung"}',
			"",
			'{"type":"error","index":0,"message":"Timed out"}',
			'{"type":"done"}',
		]);
		assert.equal(events.length, 2);
		assert.equal(events[0].type, "result");
		assert.deepEqual(events[1], {
			type: "error",
			index: 0,
			message: "Timed out",
		});
	});
	it("rejects truncated streams, repeated indices, unknown categories, and trailing events", async () => {
		const result = '{"type":"result","index":0,"category":"Delivery"}';
		const done = '{"type":"done"}';
		await assert.rejects(collectStream([result]), /ended before/);
		await assert.rejects(collectStream([result], 1), /ended before/);
		await assert.rejects(collectStream([result, done]), /ended before/);
		await assert.rejects(
			collectStream([result, result, done]),
			/invalid row index/,
		);
		await assert.rejects(
			collectStream([
				'{"type":"result","index":2,"category":"Delivery"}',
				done,
			]),
			/invalid row index/,
		);
		await assert.rejects(
			collectStream(['{"type":"result","index":0,"category":"Unknown"}', done]),
			/unknown category/,
		);
		await assert.rejects(collectStream([done, result]), /after completion/);
	});
	it("surfaces HTTP failures before reading classification events", async () => {
		const response = Response.json(
			{ error: "Backend changed" },
			{ status: 409 },
		);
		await assert.rejects(async () => {
			for await (const _event of readClassificationStream(response, {
				rowCount: 1,
				categories: new Set(["Delivery"]),
			})) {
			}
		}, /Backend changed/);
	});
});
