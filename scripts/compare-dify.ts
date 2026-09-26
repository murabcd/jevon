import { mkdir, readFile, writeFile } from "node:fs/promises"
import { basename, resolve } from "node:path"
import { categoryLabels, parseWorkbook, sourceRows } from "../src/lib/workbook"

type Sample = {
  sheetRow: number
  message: string
  reference: string
}

type Classification = {
  category?: string
  answer?: string
  confidence?: number
  latencyMs: number
  error?: string
}

type Comparison = Sample & {
  jev: Classification
  dify: Classification
}

const workbookPath = process.argv[2]
const sampleSize = Number(process.argv[3] ?? 24)
function requiredEnvironment(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is required`)
  return value
}

const difyBaseUrl = requiredEnvironment("DIFY_BASE_URL")
const difyApiKey = requiredEnvironment("DIFY_API_KEY")
const jevBaseUrl = process.env.JEV_BASE_URL ?? "http://127.0.0.1:5173"

if (!workbookPath) {
  throw new Error(
    "Usage: DIFY_BASE_URL=... DIFY_API_KEY=... bun scripts/compare-dify.ts <workbook.xlsx> [sample-size]"
  )
}
if (!Number.isInteger(sampleSize) || sampleSize < 1 || sampleSize > 100) {
  throw new Error("Sample size must be an integer from 1 to 100")
}

const workbook = await parseWorkbook(
  new File(
    [new Uint8Array(await readFile(workbookPath))],
    basename(workbookPath)
  )
)
const categories = categoryLabels(workbook, workbook.defaultCategoryColumn)
const allowed = new Set(categories)
if (categories.length < 2) throw new Error("Workbook has too few categories")

const candidates = new Map<string, Sample[]>()
for (const { sheetRow, message } of sourceRows(
  workbook,
  workbook.defaultColumn
)) {
  const reference =
    workbook.rows[sheetRow - 1]?.[workbook.defaultCategoryColumn]
  if (typeof reference !== "string" || !allowed.has(reference.trim())) continue
  if (
    message.length < 20 ||
    message.length > 300 ||
    /\d{4,}|@|https?:/i.test(message)
  ) {
    continue
  }
  const label = reference.trim()
  const bucket = candidates.get(label) ?? []
  bucket.push({ sheetRow, message, reference: label })
  candidates.set(label, bucket)
}

const rankedBuckets = [...candidates].sort((a, b) => b[1].length - a[1].length)
const sample: Sample[] = []
let pass = 0
while (sample.length < sampleSize) {
  let added = false
  for (const [, bucket] of rankedBuckets) {
    const position = Math.floor(((pass + 1) / (pass + 2)) * (bucket.length - 1))
    const item = bucket[position]
    if (item && !sample.some((row) => row.sheetRow === item.sheetRow)) {
      sample.push(item)
      added = true
      if (sample.length === sampleSize) break
    }
  }
  if (!added) break
  pass++
}
if (sample.length !== sampleSize) throw new Error("Not enough eligible rows")

const status = await fetch(new URL("/api/status", jevBaseUrl))
const jevStatus = await status.json()
if (!status.ok || !jevStatus.configured) {
  throw new Error("Local Jev API is unavailable or unconfigured")
}

async function classifyWithJev(): Promise<Map<number, Classification>> {
  const started = performance.now()
  const response = await fetch(new URL("/api/classify", jevBaseUrl), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      categories,
      rows: sample.map(({ sheetRow, message }) => ({ sheetRow, message })),
    }),
    signal: AbortSignal.timeout(180_000),
  })
  if (!response.ok) {
    throw new Error(`Jev HTTP ${response.status}: ${await response.text()}`)
  }
  const events = (await response.text())
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))
  const results = new Map<number, Classification>()
  for (const event of events) {
    if (event.type === "result") {
      results.set(event.index, {
        category: event.category,
        confidence: event.confidence,
        latencyMs: event.latencyMs,
      })
    } else if (event.type === "error") {
      results.set(event.index, {
        latencyMs: Math.round(performance.now() - started),
        error: event.message,
      })
    }
  }
  return results
}

function extractCategory(answer: string): string | undefined {
  const cleaned = answer.trim().replace(/^```(?:json)?\s*|\s*```$/gi, "")
  if (categories.includes(cleaned)) return cleaned
  try {
    const parsed = JSON.parse(cleaned)
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return undefined
    }
    const values = Object.values(parsed).filter(
      (value): value is string => typeof value === "string"
    )
    return values.length === 1 && categories.includes(values[0])
      ? values[0]
      : undefined
  } catch {
    return undefined
  }
}

async function classifyWithDify(item: Sample): Promise<Classification> {
  const started = performance.now()
  try {
    const response = await fetch(
      new URL("chat-messages", `${difyBaseUrl.replace(/\/$/, "")}/`),
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${difyApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          inputs: {},
          query: item.message,
          response_mode: "blocking",
          conversation_id: "",
          user: `jevon-comparison-${item.sheetRow}`,
          auto_generate_name: false,
        }),
        signal: AbortSignal.timeout(90_000),
      }
    )
    const payload = await response.json()
    const latencyMs = Math.round(performance.now() - started)
    if (!response.ok) {
      return {
        latencyMs,
        error: `HTTP ${response.status}: ${payload.message ?? payload.code ?? "Request failed"}`,
      }
    }
    const answer = typeof payload.answer === "string" ? payload.answer : ""
    return { category: extractCategory(answer), answer, latencyMs }
  } catch (error) {
    return {
      latencyMs: Math.round(performance.now() - started),
      error: error instanceof Error ? error.message : "Request failed",
    }
  }
}

async function classifyAllWithDify(): Promise<Classification[]> {
  const results: Classification[] = Array(sample.length)
  let cursor = 0
  async function worker() {
    while (cursor < sample.length) {
      const index = cursor++
      results[index] = await classifyWithDify(sample[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(8, sample.length) }, worker))
  return results
}

const started = performance.now()
const [jevResults, difyResults] = await Promise.all([
  classifyWithJev(),
  classifyAllWithDify(),
])
const wallMs = Math.round(performance.now() - started)
const comparisons: Comparison[] = sample.map((item, index) => ({
  ...item,
  jev: jevResults.get(index) ?? { latencyMs: 0, error: "No result" },
  dify: difyResults[index],
}))
const count = (predicate: (item: Comparison) => boolean) =>
  comparisons.filter(predicate).length
const summary = {
  sampleSize: comparisons.length,
  sheetRows: workbook.rows.length,
  categoryCount: categories.length,
  messageColumn: workbook.columns[workbook.defaultColumn]?.label,
  categoryColumn: workbook.columns[workbook.defaultCategoryColumn]?.label,
  model: jevStatus.model,
  wallMs,
  agreement: count((item) =>
    Boolean(item.jev.category && item.jev.category === item.dify.category)
  ),
  jevReferenceMatches: count((item) => item.jev.category === item.reference),
  difyReferenceMatches: count((item) => item.dify.category === item.reference),
  jevErrors: count((item) => Boolean(item.jev.error)),
  difyErrors: count((item) => Boolean(item.dify.error)),
  difyUnparsed: count((item) =>
    Boolean(item.dify.answer && !item.dify.category)
  ),
}

const escapeCell = (value: unknown) =>
  String(value ?? "—")
    .replaceAll("|", "\\|")
    .replace(/\r?\n/g, " ")
const heading = `# Jev vs Dify · ${basename(workbookPath)}\n\n`
const notes = [
  `- ${summary.sampleSize} identical messages from ${summary.sheetRows.toLocaleString()} spreadsheet rows; message column ${summary.messageColumn}, category column ${summary.categoryColumn}, and ${summary.categoryCount} category values detected by the dashboard parser.`,
  `- Each Dify message starts a separate conversation; both systems ran concurrently with up to 8 requests each.`,
  `- Spreadsheet labels are reference annotations, not independently verified ground truth.`,
  `- Rows with long, multiline, or HTML-like values in the category column were excluded from Jev's allowed labels.`,
  `- Wall time: ${(wallMs / 1000).toFixed(1)}s.`,
].join("\n")
const metrics = [
  `| Metric | Count |`,
  `| --- | ---: |`,
  `| Jev / Dify agreement | ${summary.agreement} / ${summary.sampleSize} |`,
  `| Jev matches spreadsheet label | ${summary.jevReferenceMatches} / ${summary.sampleSize} |`,
  `| Dify matches spreadsheet label | ${summary.difyReferenceMatches} / ${summary.sampleSize} |`,
  `| Jev errors | ${summary.jevErrors} |`,
  `| Dify errors | ${summary.difyErrors} |`,
  `| Dify answers without a recognized category | ${summary.difyUnparsed} |`,
].join("\n")
const table = [
  "| Row | Reference | Jev | Dify | Jev ms | Dify ms |",
  "| ---: | --- | --- | --- | ---: | ---: |",
  ...comparisons.map((item) =>
    [
      item.sheetRow,
      item.reference,
      item.jev.category ?? item.jev.error ?? "—",
      item.dify.category ?? item.dify.error ?? "Unparsed",
      item.jev.latencyMs,
      item.dify.latencyMs,
    ]
      .map(escapeCell)
      .join(" | ")
      .replace(/^/, "| ")
      .replace(/$/, " |")
  ),
].join("\n")
const details = comparisons
  .map(
    (item) =>
      `### Row ${item.sheetRow}\n\n` +
      `> ${item.message.replace(/[\\*_`[\]<>!|]/g, "\\$&").replace(/\r?\n/g, "\n> ")}\n\n` +
      `Reference: ${item.reference}  \n` +
      `Jev: ${item.jev.category ?? item.jev.error ?? "No result"}` +
      `${item.jev.confidence === undefined ? "" : ` (${Math.round(item.jev.confidence * 100)}% confidence)`}  \n` +
      `Dify: ${item.dify.category ?? item.dify.error ?? "No category parsed"}` +
      `${item.dify.category ? "" : ` · ${item.dify.answer ?? ""}`}\n`
  )
  .join("\n")

const outputDirectory = resolve("outputs")
await mkdir(outputDirectory, { recursive: true })
const stamp = new Date().toISOString().replace(/[:.]/g, "-")
const prefix = resolve(outputDirectory, `jev-dify-${stamp}`)
await Promise.all([
  writeFile(
    `${prefix}.json`,
    JSON.stringify({ summary, comparisons }, null, 2)
  ),
  writeFile(
    `${prefix}.md`,
    `${heading}${notes}\n\n## Summary\n\n${metrics}\n\n## Results\n\n${table}\n\n## Messages\n\n${details}`
  ),
])
console.log(
  JSON.stringify({ summary, report: `${prefix}.md`, data: `${prefix}.json` })
)
