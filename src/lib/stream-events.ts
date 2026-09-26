export type StreamEvent =
  | {
      type: "result"
      index: number
      category: string
      confidence?: number
      costUsd?: number
    }
  | { type: "error"; index: number; message: string }
  | { type: "done" }

export function parseStreamEvent(line: string): StreamEvent {
  const event: unknown = JSON.parse(line)
  if (typeof event !== "object" || event === null || !("type" in event)) {
    throw new Error("The API returned an invalid classification event")
  }
  if (event.type === "done") return { type: "done" }
  if (
    !("index" in event) ||
    typeof event.index !== "number" ||
    !Number.isInteger(event.index)
  ) {
    throw new Error("The API returned an invalid classification event")
  }
  if (
    event.type === "error" &&
    "message" in event &&
    typeof event.message === "string"
  ) {
    return { type: "error", index: event.index, message: event.message }
  }
  if (
    event.type === "result" &&
    "category" in event &&
    typeof event.category === "string"
  ) {
    const confidence =
      "confidence" in event && typeof event.confidence === "number"
        ? event.confidence
        : undefined
    const costUsd =
      "costUsd" in event &&
      typeof event.costUsd === "number" &&
      Number.isFinite(event.costUsd) &&
      event.costUsd >= 0
        ? event.costUsd
        : undefined
    return {
      type: "result",
      index: event.index,
      category: event.category,
      confidence,
      costUsd,
    }
  }
  throw new Error("The API returned an invalid classification event")
}
