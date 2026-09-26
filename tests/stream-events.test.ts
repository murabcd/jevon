import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { parseStreamEvent } from "../src/lib/stream-events"

describe("classification stream boundary", () => {
  it("accepts the three event shapes emitted by the API", () => {
    assert.deepEqual(
      parseStreamEvent(
        '{"type":"result","index":2,"category":"Delivery","confidence":0.9,"costUsd":0.000042,"latencyMs":12}'
      ),
      {
        type: "result",
        index: 2,
        category: "Delivery",
        confidence: 0.9,
        costUsd: 0.000042,
      }
    )
    assert.deepEqual(
      parseStreamEvent('{"type":"error","index":3,"message":"Timed out"}'),
      {
        type: "error",
        index: 3,
        message: "Timed out",
      }
    )
    assert.deepEqual(parseStreamEvent('{"type":"done"}'), { type: "done" })
  })

  it("rejects malformed results before they change counts", () => {
    assert.throws(
      () =>
        parseStreamEvent('{"type":"result","index":"2","category":"Delivery"}'),
      /invalid classification event/
    )
    assert.throws(
      () => parseStreamEvent('{"type":"result","index":2}'),
      /invalid classification event/
    )
    assert.deepEqual(
      parseStreamEvent(
        '{"type":"result","index":2,"category":"Delivery","costUsd":-1}'
      ),
      {
        type: "result",
        index: 2,
        category: "Delivery",
        confidence: undefined,
        costUsd: undefined,
      }
    )
    assert.throws(
      () => parseStreamEvent('{"type":"unknown","index":2}'),
      /invalid classification event/
    )
  })
})
