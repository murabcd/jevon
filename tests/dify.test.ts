import { describe, expect, test } from "bun:test"
import { extractDifyCategory } from "../server/dify"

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
