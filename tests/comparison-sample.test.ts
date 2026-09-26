import { describe, expect, test } from "bun:test"
import { comparisonSample } from "../src/lib/comparison-sample"
import type { ParsedWorkbook } from "../src/lib/workbook"

const workbook: ParsedWorkbook = {
  fileName: "sample.xlsx",
  sheetName: "Sheet1",
  columns: [
    { index: 0, label: "A", example: "Message" },
    { index: 1, label: "B", example: "Category" },
  ],
  defaultColumn: 0,
  defaultCategoryColumn: 1,
  hasHeader: true,
  rows: [
    ["Message", "Category"],
    ["Where can I find my package today?", "Delivery"],
    ["I need to update the payment card", "Payment"],
    ["Can I return the damaged order?", "Returns"],
    ["Has my package been delivered yet?", "Delivery"],
    ["What is the refund status for my order?", "Returns"],
  ],
}

describe("comparison sample", () => {
  test("selects distinct rows with sheet labels from the same message column", () => {
    const sample = comparisonSample(workbook, 4)
    expect(sample).toHaveLength(4)
    expect(new Set(sample.map((row) => row.sheetRow)).size).toBe(4)
    for (const row of sample) {
      expect(row.message).toBe(workbook.rows[row.sheetRow - 1][0])
      expect(row.reference).toBe(workbook.rows[row.sheetRow - 1][1])
    }
    expect(comparisonSample(workbook, 4)).toEqual(sample)
  })
})
