import { Suspense, type RefObject } from "react"
import NumberFlow from "@number-flow/react"
import useSWR from "swr"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import {
  Bar,
  BarChart,
  BarStack,
  CartesianGrid,
  Pie,
  PieChart,
  XAxis,
} from "@/components/ui/recharts-primitives"
import { Skeleton } from "@/components/ui/skeleton"
import type { Snapshot } from "@/hooks/use-classifier"
import {
  remainingCategoriesKey,
  summarizeCategories,
  type CategorySummary,
} from "@/lib/dashboard-data"

const number = new Intl.NumberFormat("en-US")
const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 4,
  maximumFractionDigits: 8,
})
const rubles = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
})
const numberFlowTiming = {
  duration: 260,
  easing: "cubic-bezier(0.23, 1, 0.32, 1)",
}
const confidenceRanges = ["0–49%", "50–79%", "80–100%"]

type UsdRubRate = { rate: number; date: string }

async function fetchUsdRubRate(url: string): Promise<UsdRubRate> {
  const response = await fetch(url)
  if (!response.ok) throw new Error("USD/RUB rate is unavailable")
  const data: unknown = await response.json()
  if (
    typeof data !== "object" ||
    data === null ||
    !("rate" in data) ||
    typeof data.rate !== "number" ||
    !Number.isFinite(data.rate) ||
    data.rate <= 0 ||
    !("date" in data) ||
    typeof data.date !== "string"
  ) {
    throw new Error("The USD/RUB rate response is invalid")
  }
  return { rate: data.rate, date: data.date }
}

function ProviderCost({
  name,
  snapshot,
  usdRub,
}: {
  name: string
  snapshot: Snapshot
  usdRub?: UsdRubRate
}) {
  if (snapshot.categorized === 0) return null
  const complete = snapshot.priced === snapshot.processed
  const detail =
    name === "Jev"
      ? "Estimated at TypeSafe's published $0.042 per million input tokens; output is free."
      : "Dify-reported USD model cost; retrieval, reranking, and tool charges may be excluded."
  const coverage = complete
    ? ""
    : ` Usage available for ${snapshot.priced} of ${snapshot.processed} processed rows.`
  const conversion = usdRub
    ? ` RUB converted at the Bank of Russia rate on ${usdRub.date}: 1 USD = ${usdRub.rate} RUB.`
    : ""
  return (
    <span className="provider-cost" title={`${detail}${coverage}${conversion}`}>
      {snapshot.priced > 0 ? (
        <>
          {complete ? "" : "≥"}
          {dollars.format(snapshot.costUsd)}
          {usdRub && (
            <>
              <span className="cost-separator">·</span>
              {complete ? "" : "≥"}₽
              {rubles.format(snapshot.costUsd * usdRub.rate)}
            </>
          )}
        </>
      ) : (
        "—"
      )}
    </span>
  )
}

function LegendPlaceholder() {
  return (
    <div className="legend" aria-hidden="true">
      {Array.from({ length: 8 }, (_, index) => (
        <div className="legend-row" key={index}>
          <Skeleton className="size-2 animate-none rounded-full" />
          <Skeleton className="h-2 w-4/5 animate-none" />
          <Skeleton className="h-2 w-7 animate-none" />
          <Skeleton className="h-2 w-8 animate-none" />
        </div>
      ))}
    </div>
  )
}

function BarsPlaceholder() {
  return (
    <div className="bars-placeholder" aria-hidden="true">
      {confidenceRanges.map((range) => (
        <Skeleton key={range} className="bars-placeholder-bar animate-none" />
      ))}
    </div>
  )
}

function Distribution({
  name,
  total,
  snapshot,
  categories,
  targetRef,
  usdRub,
}: {
  name: string
  total: number
  snapshot: Snapshot
  categories: CategorySummary
  targetRef: RefObject<HTMLDivElement | null>
  usdRub?: UsdRubRate
}) {
  const chartConfig = Object.fromEntries(
    categories.items.map((item) => [
      item.key,
      { label: item.label, color: item.color },
    ])
  ) satisfies ChartConfig
  const pieData = categories.items.map((item) => ({
    category: item.key,
    value: item.value,
    fill: `var(--color-${item.key})`,
  }))
  return (
    <div className="provider-distribution">
      <div className="provider-heading">
        <span className="provider-name">{name}</span>
        <ProviderCost name={name} snapshot={snapshot} usdRub={usdRub} />
      </div>
      <div className="distribution">
        <div className="donut-wrap" ref={targetRef}>
          {snapshot.categorized > 0 ? (
            <Suspense
              fallback={
                <div className="donut-loading-ring" aria-hidden="true" />
              }
            >
              <ChartContainer config={chartConfig} className="donut-chart">
                <PieChart accessibilityLayer>
                  <ChartTooltip
                    cursor={false}
                    content={<ChartTooltipContent hideLabel />}
                  />
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="category"
                    innerRadius="58%"
                    outerRadius="91%"
                    startAngle={90}
                    endAngle={-270}
                    stroke="none"
                    isAnimationActive={false}
                  />
                </PieChart>
              </ChartContainer>
            </Suspense>
          ) : (
            <div className="donut-loading-ring" aria-hidden="true" />
          )}
          <div className="donut-center">
            <NumberFlow
              className="donut-number"
              value={snapshot.categorized}
              locales="en-US"
              transformTiming={numberFlowTiming}
              spinTiming={numberFlowTiming}
              opacityTiming={{ duration: 160, easing: "ease-out" }}
            />
            <span className="donut-subtitle">
              of{" "}
              <NumberFlow
                value={total}
                locales="en-US"
                transformTiming={numberFlowTiming}
                spinTiming={numberFlowTiming}
                opacityTiming={{ duration: 160, easing: "ease-out" }}
              />
            </span>
          </div>
        </div>
        {categories.items.length > 0 ? (
          <div className="legend">
            {categories.items.map((item) => (
              <div className="legend-row" key={item.key}>
                <span
                  className="legend-swatch"
                  style={{ backgroundColor: item.color }}
                />
                <span className="legend-label" title={item.label}>
                  {item.label}
                </span>
                <span className="legend-value">
                  {number.format(item.value)}
                </span>
                <span className="legend-percent">
                  {snapshot.categorized
                    ? `${Math.round((item.value / snapshot.categorized) * 100)}%`
                    : "0%"}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <LegendPlaceholder />
        )}
      </div>
    </div>
  )
}

export function DashboardCharts({
  total,
  jev,
  dify,
  labels,
  jevTarget,
  difyTarget,
}: {
  total: number
  jev: Snapshot
  dify: Snapshot
  labels: string[]
  jevTarget: RefObject<HTMLDivElement | null>
  difyTarget: RefObject<HTMLDivElement | null>
}) {
  const { data: usdRub } = useSWR("/api/fx", fetchUsdRubRate, {
    refreshInterval: 60 * 60 * 1000,
  })
  const jevCategories = summarizeCategories(labels, jev.counts, jev.categorized)
  const difyCategories = summarizeCategories(
    labels,
    dify.counts,
    dify.categorized
  )
  const chartConfig = Object.fromEntries(
    jevCategories.items.map((item) => [
      item.key,
      { label: item.label, color: item.color },
    ])
  ) satisfies ChartConfig
  const confidenceCount = jev.confidenceBuckets.reduce(
    (sum, bucket) =>
      sum +
      Object.values(bucket).reduce(
        (bucketTotal, count) => bucketTotal + count,
        0
      ),
    0
  )
  const barData = confidenceRanges.map((part, index) => {
    const bucket = jev.confidenceBuckets[index] ?? {}
    return {
      part,
      ...Object.fromEntries(
        jevCategories.visible.map((item) => [item.key, bucket[item.label] ?? 0])
      ),
      [remainingCategoriesKey]: Object.entries(bucket).reduce(
        (sum, [label, count]) =>
          jevCategories.visible.some((item) => item.label === label)
            ? sum
            : sum + count,
        0
      ),
    }
  })

  return (
    <section className="charts-column" aria-label="Categorization results">
      <div className="chart-title">Messages</div>
      <div className="comparison-distributions">
        <Distribution
          name="Jev"
          total={total}
          snapshot={jev}
          categories={jevCategories}
          targetRef={jevTarget}
          usdRub={usdRub}
        />
        <Distribution
          name="Dify"
          total={total}
          snapshot={dify}
          categories={difyCategories}
          targetRef={difyTarget}
          usdRub={usdRub}
        />
      </div>
      <div className="bars-title">
        <div className="chart-title">Confidence</div>
        <div className="provider-name">Jev</div>
      </div>
      <div className="bars-wrap">
        {confidenceCount > 0 ? (
          <Suspense fallback={<BarsPlaceholder />}>
            <ChartContainer config={chartConfig} className="bars-chart">
              <BarChart
                data={barData}
                accessibilityLayer
                barCategoryGap="62%"
                margin={{ top: 18, right: 4, left: 4, bottom: 2 }}
              >
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="part"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={10}
                />
                <ChartTooltip content={<ChartTooltipContent hideLabel />} />
                <BarStack stackId="categories" radius={[4, 4, 0, 0]}>
                  {jevCategories.items.map((item) => (
                    <Bar
                      key={item.key}
                      dataKey={item.key}
                      fill={`var(--color-${item.key})`}
                      barSize={52}
                      isAnimationActive={false}
                    />
                  ))}
                </BarStack>
              </BarChart>
            </ChartContainer>
          </Suspense>
        ) : jev.categorized > 0 ? (
          <p className="bars-message">
            Run classification again to see confidence
          </p>
        ) : (
          <BarsPlaceholder />
        )}
      </div>
    </section>
  )
}
