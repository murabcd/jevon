import { Suspense } from "react"
import NumberFlow from "@number-flow/react"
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
  type CategorySummary,
} from "@/lib/dashboard-data"

const number = new Intl.NumberFormat("en-US")
const numberFlowTiming = {
  duration: 260,
  easing: "cubic-bezier(0.23, 1, 0.32, 1)",
}
const confidenceRanges = ["0–49%", "50–79%", "80–100%"]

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

export function DashboardCharts({
  total,
  snapshot,
  categories,
}: {
  total: number
  snapshot: Snapshot
  categories: CategorySummary
}) {
  const { items, visible } = categories
  const chartConfig = Object.fromEntries(
    items.map((item) => [item.key, { label: item.label, color: item.color }])
  ) satisfies ChartConfig
  const pieData = items.map((item) => ({
    category: item.key,
    value: item.value,
    fill: `var(--color-${item.key})`,
  }))
  const confidenceCount = snapshot.confidenceBuckets.reduce(
    (sum, bucket) =>
      sum +
      Object.values(bucket).reduce(
        (bucketTotal, count) => bucketTotal + count,
        0
      ),
    0
  )
  const barData = confidenceRanges.map((part, index) => {
    const bucket = snapshot.confidenceBuckets[index] ?? {}
    return {
      part,
      ...Object.fromEntries(
        visible.map((item) => [item.key, bucket[item.label] ?? 0])
      ),
      [remainingCategoriesKey]: Object.entries(bucket).reduce(
        (sum, [label, count]) =>
          visible.some((item) => item.label === label) ? sum : sum + count,
        0
      ),
    }
  })

  return (
    <section className="charts-column" aria-label="Categorization results">
      <div className="chart-title">Messages</div>
      <div className="distribution">
        <div className="donut-wrap">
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
        {items.length > 0 ? (
          <div className="legend">
            {items.map((item) => (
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
      <div className="chart-title bars-title">Confidence</div>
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
                  {items.map((item) => (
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
        ) : snapshot.categorized > 0 ? (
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
