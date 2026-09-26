import { useMemo, useRef, useState } from "react"
import useSWR from "swr"
import {
  categoryLabels,
  parseWorkbook,
  sourceRows,
  type ParsedWorkbook,
} from "@/lib/workbook"
import { parseStreamEvent, type StreamEvent } from "@/lib/stream-events"

export type Snapshot = {
  processed: number
  categorized: number
  failed: number
  counts: Record<string, number>
  confidenceBuckets: Record<string, number>[]
  animation: number
  flights: { id: number; message: string; category: string }[]
}
const blank = (): Snapshot => ({
  processed: 0,
  categorized: 0,
  failed: 0,
  counts: {},
  confidenceBuckets: [{}, {}, {}],
  animation: 0,
  flights: [],
})

async function fetchStatus(url: string): Promise<{ configured: boolean }> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Status request failed: ${response.status}`)
  const data: unknown = await response.json()
  if (
    typeof data !== "object" ||
    data === null ||
    !("configured" in data) ||
    typeof data.configured !== "boolean"
  ) {
    throw new Error("The status response is invalid")
  }
  return { configured: data.configured }
}

export function useClassifier() {
  const [workbook, setWorkbook] = useState<ParsedWorkbook | null>(null)
  const [snapshot, setSnapshot] = useState<Snapshot>(blank)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState("")
  const { data: status, error: statusError } = useSWR(
    "/api/status",
    fetchStatus,
    { shouldRetryOnError: false }
  )
  const configured = statusError ? false : (status?.configured ?? null)
  const rows = useMemo(
    () => (workbook ? sourceRows(workbook, workbook.defaultColumn) : []),
    [workbook]
  )
  const categories = useMemo(
    () =>
      workbook ? categoryLabels(workbook, workbook.defaultCategoryColumn) : [],
    [workbook]
  )
  const abortRef = useRef<AbortController | null>(null)

  async function chooseFile(file?: File) {
    if (!file) return
    setError("")
    setSnapshot(blank())
    try {
      const parsed = await parseWorkbook(file)
      setWorkbook(parsed)
      if (categoryLabels(parsed, parsed.defaultCategoryColumn).length < 2) {
        setError("Could not detect a category column in the first sheet")
      }
    } catch (caught) {
      setWorkbook(null)
      setError(caught instanceof Error ? caught.message : "Could not open file")
    }
  }

  async function run() {
    if (!rows.length || abortRef.current) return
    if (
      categories.length < 2 ||
      categories.length > 100 ||
      workbook?.defaultCategoryColumn === workbook?.defaultColumn
    ) {
      setError("The sheet needs a separate column with 2–100 categories")
      return
    }
    if (rows.some((row) => row.message.length > 20000)) {
      setError("A message exceeds 20,000 characters")
      return
    }
    setError("")
    setRunning(true)
    const seen = new Set<number>()
    const next = blank()
    setSnapshot(next)
    const controller = new AbortController()
    abortRef.current = controller
    let timer: ReturnType<typeof setTimeout> | null = null
    const publish = () =>
      setSnapshot({
        ...next,
        counts: { ...next.counts },
        confidenceBuckets: next.confidenceBuckets.map((bucket) => ({
          ...bucket,
        })),
      })
    const flush = () => {
      if (timer) return
      timer = setTimeout(() => {
        publish()
        timer = null
      }, 80)
    }
    const consume = (event: StreamEvent) => {
      if (
        event.type === "done" ||
        event.index < 0 ||
        event.index >= rows.length ||
        seen.has(event.index)
      )
        return
      seen.add(event.index)
      next.processed += 1
      if (event.type === "result") {
        next.categorized += 1
        next.counts[event.category] = (next.counts[event.category] ?? 0) + 1
        const confidence = event.confidence
        if (
          typeof confidence === "number" &&
          Number.isFinite(confidence) &&
          confidence >= 0 &&
          confidence <= 1
        ) {
          const bucket =
            next.confidenceBuckets[
              confidence < 0.5 ? 0 : confidence < 0.8 ? 1 : 2
            ]
          bucket[event.category] = (bucket[event.category] ?? 0) + 1
        }
        next.animation += 1
        next.flights = [
          ...next.flights.slice(-11),
          {
            id: next.animation,
            message: rows[event.index].message,
            category: event.category,
          },
        ]
      } else {
        next.failed += 1
      }
      flush()
    }
    try {
      const response = await fetch("/api/classify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows, categories }),
        signal: controller.signal,
      })
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => null)
        const message =
          typeof body === "object" &&
          body !== null &&
          "error" in body &&
          typeof body.error === "string"
            ? body.error
            : `API returned ${response.status}`
        throw new Error(message)
      }
      if (!response.body)
        throw new Error("The API did not return a result stream")
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ""
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split("\n")
        buffer = lines.pop() ?? ""
        for (const line of lines) if (line) consume(parseStreamEvent(line))
      }
      if (buffer.trim()) consume(parseStreamEvent(buffer))
    } catch (caught) {
      if (!controller.signal.aborted)
        setError(
          caught instanceof Error ? caught.message : "Classification stopped"
        )
    } finally {
      if (timer) clearTimeout(timer)
      publish()
      setRunning(false)
      abortRef.current = null
    }
  }

  function stop() {
    abortRef.current?.abort()
  }

  return {
    workbook,
    categories,
    rows,
    snapshot,
    running,
    error,
    configured,
    chooseFile,
    run,
    stop,
  }
}
