import { randomUUID } from "node:crypto"
import { z } from "zod"

export type DifyConfig = {
  apiKey: string
  baseUrl: string
}

export const DIFY_CONCURRENCY = 4
const MAX_ATTEMPTS = 6
const RATE_LIMIT_SPACING_MS = 1000
const RETRY_BASE_MS = 2000
const MAX_FALLBACK_DELAY_MS = 30_000
const MAX_RETRY_AFTER_MS = 60_000

export function createDifyRateLimiter() {
  let cooldownUntil = 0
  let nextStart = 0
  let limited = false

  return {
    pause(delayMs: number) {
      limited = true
      cooldownUntil = Math.max(cooldownUntil, Date.now() + delayMs)
    },
    async wait(signal: AbortSignal) {
      if (!limited) return
      while (true) {
        const start = Math.max(Date.now(), cooldownUntil, nextStart)
        nextStart = start + RATE_LIMIT_SPACING_MS
        await abortableDelay(Math.max(0, start - Date.now()), signal)
        if (Date.now() >= cooldownUntil) return
      }
    },
  }
}

export type DifyRateLimiter = ReturnType<typeof createDifyRateLimiter>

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

function retryAfterMs(response: Response): number | undefined {
  const header = response.headers.get("Retry-After")
  if (!header) return undefined
  const seconds = Number(header)
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000
  const date = Date.parse(header)
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : undefined
}

export async function requestDifyAnswer(
  message: string,
  config: DifyConfig,
  signal: AbortSignal,
  limiter: DifyRateLimiter = createDifyRateLimiter()
): Promise<string> {
  const url = new URL("chat-messages", `${config.baseUrl.replace(/\/$/, "")}/`)
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    await limiter.wait(signal)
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
    const raw: unknown = await response.json().catch(() => null)
    const parsed = difyResponse.safeParse(raw)
    const payload = parsed.success ? parsed.data : null
    if (response.ok) {
      if (typeof payload?.answer !== "string") {
        throw new Error("Dify returned no classification answer")
      }
      return payload.answer
    }
    const detail =
      typeof payload?.message === "string"
        ? payload.message
        : typeof payload?.code === "string"
          ? payload.code
          : response.status === 429
            ? "Too Many Requests"
            : "Request failed"
    const rateLimited =
      response.status === 429 || /\b429\b|too many requests|rate[_ -]?limit/i.test(detail)
    if (rateLimited && attempt < MAX_ATTEMPTS - 1) {
      const fallbackMs = Math.min(
        MAX_FALLBACK_DELAY_MS,
        RETRY_BASE_MS * 2 ** attempt
      )
      limiter.pause(
        Math.min(MAX_RETRY_AFTER_MS, retryAfterMs(response) ?? fallbackMs)
      )
      continue
    }
    throw new Error(
      `Dify HTTP ${response.status}: ${detail.slice(0, 240)}${rateLimited ? ` (rate limit persisted after ${MAX_ATTEMPTS} attempts)` : ""}`
    )
  }
  throw new Error("Dify rate limit exceeded")
}

export async function classifyWithDify(
  message: string,
  allowed: ReadonlySet<string>,
  config: DifyConfig,
  signal: AbortSignal,
  limiter?: DifyRateLimiter
): Promise<string> {
  const answer = await requestDifyAnswer(message, config, signal, limiter)
  const category = extractDifyCategory(answer, allowed)
  if (!category) throw new Error("Dify returned an unknown category")
  return category
}
