import {
  categoryLabels,
  sourceRows,
  type ParsedWorkbook,
  type SourceRow,
} from "./workbook"

export type ComparisonRow = SourceRow & { reference: string }

export function comparisonSample(
  workbook: ParsedWorkbook,
  size: number
): ComparisonRow[] {
  const allRows = sourceRows(workbook, workbook.defaultColumn)
  const allowed = new Set(
    categoryLabels(workbook, workbook.defaultCategoryColumn)
  )
  const buckets = new Map<string, ComparisonRow[]>()
  for (const row of allRows) {
    const value =
      workbook.rows[row.sheetRow - 1]?.[workbook.defaultCategoryColumn]
    if (typeof value !== "string") continue
    const reference = value.trim()
    if (
      !allowed.has(reference) ||
      row.message.length < 20 ||
      row.message.length > 300 ||
      /\d{4,}|@|https?:/i.test(row.message)
    ) {
      continue
    }
    const bucket = buckets.get(reference) ?? []
    bucket.push({ ...row, reference })
    buckets.set(reference, bucket)
  }

  const ranked = [...buckets.values()].sort((a, b) => b.length - a.length)
  const selected: ComparisonRow[] = []
  const seen = new Set<number>()
  const target = Math.min(size, allRows.length)
  let pass = 0
  while (selected.length < target) {
    let added = false
    for (const bucket of ranked) {
      const position = Math.floor(
        ((pass + 1) / (pass + 2)) * (bucket.length - 1)
      )
      const item = bucket[position]
      if (!item || seen.has(item.sheetRow)) continue
      selected.push(item)
      seen.add(item.sheetRow)
      added = true
      if (selected.length === target) break
    }
    if (!added) break
    pass++
  }
  if (selected.length < target) {
    for (const row of allRows) {
      if (seen.has(row.sheetRow)) continue
      const value =
        workbook.rows[row.sheetRow - 1]?.[workbook.defaultCategoryColumn]
      selected.push({
        ...row,
        reference: typeof value === "string" ? value.trim() : "",
      })
      if (selected.length === target) break
    }
  }
  return selected
}
