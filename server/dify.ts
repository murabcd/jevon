import { randomUUID } from "node:crypto"
import { z } from "zod"

export type DifyConfig = {
  apiKey: string
  baseUrl: string
}

export function extractDifyCategory(
  answer: string,
  allowed: ReadonlySet<string>
): string | undefined {
  const cleaned = answer.trim().replace(/^```(?:json)?\s*|\s*```$/gi, "")
  if (allowed.has(cleaned)) return cleaned
  try {
    const value: unknown = JSON.parse(cleaned)
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return undefined
    }
    const matches = Object.values(value).filter(
      (item): item is string =>
        typeof item === "string" && allowed.has(item.trim())
    )
    return matches.length === 1 ? matches[0].trim() : undefined
  } catch {
    return undefined
  }
}

const difyResponse = z.object({
  answer: z.unknown().optional(),
  message: z.unknown().optional(),
  code: z.unknown().optional(),
})

function abortableDelay(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason)
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    signal.addEventListener("abort", onAbort, { once: true })
  })
}

export async function classifyWithDify(
  message: string,
  allowed: ReadonlySet<string>,
  config: DifyConfig,
  signal: AbortSignal
): Promise<string> {
  const url = new URL("chat-messages", `${config.baseUrl.replace(/\/$/, "")}/`)
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        inputs: {},
        query: message,
        response_mode: "blocking",
        conversation_id: "",
        user: `jevon-${randomUUID()}`,
        auto_generate_name: false,
      }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(90_000)]),
    })
    const payload = difyResponse.parse(await response.json())
    if (response.ok) {
      if (typeof payload.answer !== "string") {
        throw new Error("Dify returned no classification answer")
      }
      const category = extractDifyCategory(payload.answer, allowed)
      if (!category) throw new Error("Dify returned an unknown category")
      return category
    }
    const detail =
      typeof payload.message === "string"
        ? payload.message
        : typeof payload.code === "string"
          ? payload.code
          : "Request failed"
    if (
      attempt < 2 &&
      (response.status === 429 || /429 Too Many Requests/.test(detail))
    ) {
      await abortableDelay((attempt + 1) * 750, signal)
      continue
    }
    throw new Error(`Dify HTTP ${response.status}: ${detail.slice(0, 240)}`)
  }
  throw new Error("Dify rate limit exceeded")
}
