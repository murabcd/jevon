export type UsdRubRate = { rate: number; date: string }

const SOURCE_URL = "https://www.cbr.ru/scripts/XML_daily.asp"
const CACHE_MS = 60 * 60 * 1000
let cached: { value: UsdRubRate; expiresAt: number } | undefined
let pending: Promise<UsdRubRate> | undefined

export function parseUsdRubRate(xml: string): UsdRubRate {
  const rawDate = xml.match(/<ValCurs\b[^>]*\bDate="(\d{2})\.(\d{2})\.(\d{4})"/)
  const usd = [...xml.matchAll(/<Valute\b[^>]*>[\s\S]*?<\/Valute>/g)]
    .map(([entry]) => entry)
    .find((entry) => /<CharCode>USD<\/CharCode>/.test(entry))
  const nominal = usd?.match(/<Nominal>(\d+)<\/Nominal>/)?.[1]
  const value = usd?.match(/<Value>(\d+(?:,\d+)?)<\/Value>/)?.[1]
  if (!rawDate || !nominal || !value) {
    throw new Error("The Bank of Russia did not return a USD/RUB rate")
  }
  const rate = Number(value.replace(",", ".")) / Number(nominal)
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error("The Bank of Russia returned an invalid USD/RUB rate")
  }
  return { rate, date: `${rawDate[3]}-${rawDate[2]}-${rawDate[1]}` }
}

export async function getUsdRubRate(): Promise<UsdRubRate> {
  if (cached && cached.expiresAt > Date.now()) return cached.value
  pending ??= (async () => {
    const response = await fetch(SOURCE_URL, {
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) throw new Error(`Bank of Russia HTTP ${response.status}`)
    const value = parseUsdRubRate(await response.text())
    cached = { value, expiresAt: Date.now() + CACHE_MS }
    return value
  })()
  try {
    return await pending
  } finally {
    pending = undefined
  }
}
