export type SourceRow = {
  sheetRow: number
  message: string
}

export type ParsedWorkbook = {
  fileName: string
  sheetName: string
  columns: { index: number; label: string; example: string }[]
  defaultColumn: number
  defaultCategoryColumn: number
  rows: unknown[][]
  hasHeader: boolean
}

const headerWords =
  /^(message|text|query|question|customer message|сообщение|текст|вопрос|обращение|запрос|реплика)$/i
const categoryHeaderWords =
  /^(category|intent|label|категория|интент|тема|метка)$/i
const isCategory = (value: unknown): value is string =>
  typeof value === "string" &&
  value.trim().length > 0 &&
  value.trim().length <= 80 &&
  !/[\r\n<>]/.test(value)

function textValue(value: unknown): string {
  if (value === null || value === undefined) return ""
  return String(value).trim()
}

function columnScore(rows: unknown[][], index: number): number {
  const values = rows
    .slice(0, 250)
    .map((row) => textValue(row[index]))
    .filter(Boolean)
  if (!values.length) return 0
  const long =
    values.filter((value) => value.length >= 24).length / values.length
  const unique = new Set(values).size / values.length
  const average =
    values.reduce((sum, value) => sum + Math.min(value.length, 180), 0) /
    values.length
  return long * 4 + unique * 2 + average / 90
}

function categoryScore(rows: unknown[][], index: number): number {
  const values = rows
    .map((row) => row[index])
    .filter(isCategory)
    .map((value) => value.trim())
  const unique = new Set(values).size
  if (unique < 2 || unique > 100 || values.length < 2) return 0
  return (values.length / rows.length) * 2 + (1 - unique / values.length)
}

export async function parseWorkbook(file: File): Promise<ParsedWorkbook> {
  if (!/\.xlsx?$/i.test(file.name))
    throw new Error("Choose an .xlsx or .xls file")
  const XLSX = await import("xlsx")
  const workbook = XLSX.read(await file.arrayBuffer(), {
    type: "array",
    cellDates: true,
  })
  const sheetName = workbook.SheetNames[0]
  if (!sheetName) throw new Error("The workbook has no sheets")
  const sheet = workbook.Sheets[sheetName]
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: "",
    raw: true,
    blankrows: true,
  })
  if (rows.length > 50000)
    throw new Error("This dashboard supports up to 50,000 sheet rows")
  if (!rows.some((row) => row.some((value) => textValue(value)))) {
    throw new Error("The first sheet has no data")
  }
  const first = rows.find((row) => row.some((value) => textValue(value))) ?? []
  const hasHeader = first.some(
    (value) =>
      headerWords.test(textValue(value)) ||
      categoryHeaderWords.test(textValue(value))
  )
  const dataRows = hasHeader ? rows.slice(1) : rows
  const width = Math.min(
    12,
    rows.reduce((max, row) => Math.max(max, row.length), 0)
  )
  const columns = Array.from({ length: width }, (_, index) => ({
    index,
    label: XLSX.utils.encode_col(index),
    example: textValue(
      dataRows.find((row) => textValue(row[index]))?.[index]
    ).slice(0, 46),
  }))
  const namedColumn = hasHeader
    ? first.findIndex((value) => headerWords.test(textValue(value)))
    : -1
  const defaultColumn =
    namedColumn >= 0
      ? namedColumn
      : columns.reduce(
          (best, column) =>
            columnScore(dataRows, column.index) > columnScore(dataRows, best)
              ? column.index
              : best,
          0
        )
  const namedCategoryColumn = hasHeader
    ? first.findIndex((value) => categoryHeaderWords.test(textValue(value)))
    : -1
  const defaultCategoryColumn =
    namedCategoryColumn >= 0
      ? namedCategoryColumn
      : columns.reduce(
          (best, item) =>
            categoryScore(dataRows, item.index) > categoryScore(dataRows, best)
              ? item.index
              : best,
          0
        )
  return {
    fileName: file.name,
    sheetName,
    columns,
    defaultColumn,
    defaultCategoryColumn,
    rows,
    hasHeader,
  }
}

export function sourceRows(
  workbook: ParsedWorkbook,
  columnIndex: number
): SourceRow[] {
  const start = workbook.hasHeader ? 1 : 0
  return workbook.rows.slice(start).flatMap((row, index) => {
    const message = textValue(row[columnIndex])
    return message ? [{ sheetRow: index + start + 1, message }] : []
  })
}

export function categoryLabels(
  workbook: ParsedWorkbook,
  columnIndex: number
): string[] {
  const start = workbook.hasHeader ? 1 : 0
  const counts = new Map<string, number>()
  for (const row of workbook.rows.slice(start)) {
    const value = row[columnIndex]
    if (!isCategory(value)) continue
    const label = value.trim()
    counts.set(label, (counts.get(label) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([label]) => label)
}
