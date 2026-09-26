import { describe, expect, test } from "bun:test"
import {
  classifyWithDify,
  createDifyRateLimiter,
  difyCostUsd,
  extractDifyCategory,
} from "../server/dify"

const allowed = new Set(["Delivery", "Payment", "Returns"])

describe("Dify category extraction", () => {
  test("accepts an allowed plain label or JSON field", () => {
    expect(extractDifyCategory(" Delivery ", allowed)).toBe("Delivery")
    expect(extractDifyCategory('{"category":"Payment"}', allowed)).toBe(
      "Payment"
    )
    expect(
      extractDifyCategory('```json\n{"category":"Returns"}\n```', allowed)
    ).toBe("Returns")
  })

  test("rejects unrecognized or ambiguous answers", () => {
    expect(extractDifyCategory("Shipping", allowed)).toBeUndefined()
    expect(
      extractDifyCategory('{"first":"Delivery","second":"Payment"}', allowed)
    ).toBeUndefined()
  })
})

test("uses only Dify-reported USD prices", () => {
  expect(
    difyCostUsd({ usage: { total_price: "0.0012890", currency: "USD" } })
  ).toBe(0.001289)
  expect(difyCostUsd({ usage: { total_price: "0", currency: "USD" } })).toBe(0)
  expect(
    difyCostUsd({ usage: { total_price: "0.03", currency: "RUB" } })
  ).toBeUndefined()
  expect(
    difyCostUsd({ usage: { total_price: "invalid", currency: "USD" } })
  ).toBeUndefined()
  expect(difyCostUsd(undefined)).toBeUndefined()
})

test("recovers when Dify wraps an upstream rate limit in HTTP 400", async () => {
  const originalFetch = globalThis.fetch
  let attempts = 0
  globalThis.fetch = async () => {
    attempts += 1
    if (attempts <= 3) {
      return Response.json(
        { message: "Run failed: [jina] 429 Too Many Requests for /rerank" },
        { status: 400, headers: { "Retry-After": "0" } }
      )
    }
    return Response.json({
      answer: "Delivery",
      metadata: { usage: { total_price: "0.0012890", currency: "USD" } },
    })
  }
  try {
    const result = await classifyWithDify(
      "Where is my order?",
      allowed,
      { apiKey: "test-key", baseUrl: "https://dify.example/v1" },
      new AbortController().signal
    )
    expect(result).toEqual({ category: "Delivery", costUsd: 0.001289 })
    expect(attempts).toBe(4)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test("recovers from a non-JSON HTTP 429 response", async () => {
  const originalFetch = globalThis.fetch
  let attempts = 0
  globalThis.fetch = async () => {
    attempts += 1
    return attempts === 1
      ? new Response("Too Many Requests", {
          status: 429,
          headers: { "Retry-After": "0" },
        })
      : Response.json({ answer: "Payment" })
  }
  try {
    expect(
      await classifyWithDify(
        "How can I pay?",
        allowed,
        { apiKey: "test-key", baseUrl: "https://dify.example/v1" },
        new AbortController().signal
      )
    ).toEqual({ category: "Payment", costUsd: undefined })
    expect(attempts).toBe(2)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test("stops waiting for a shared rate-limit cooldown when aborted", async () => {
  const limiter = createDifyRateLimiter()
  const controller = new AbortController()
  limiter.pause(60_000)
  const waiting = limiter.wait(controller.signal)
  controller.abort()
  await expect(waiting).rejects.toBeDefined()
})

test("paces pending requests after a shared rate limit", async () => {
  const limiter = createDifyRateLimiter()
  const signal = new AbortController().signal
  limiter.pause(0)
  const starts = await Promise.all([
    limiter.wait(signal).then(() => performance.now()),
    limiter.wait(signal).then(() => performance.now()),
  ])
  expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(900)
})
