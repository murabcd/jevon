const palette = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
  "var(--chart-7)",
  "var(--chart-8)",
]

export const remainingCategoriesKey = "remaining-categories"

export type CategoryItem = {
  key: string
  label: string
  value: number
  color: string
}

export function summarizeCategories(
  labels: string[],
  counts: Record<string, number>,
  categorized: number
) {
  const ranked: CategoryItem[] = labels
    .map((label, index) => ({
      key: `category-${index}`,
      label,
      value: counts[label] ?? 0,
      color: palette[index % palette.length],
    }))
    .sort((a, b) => b.value - a.value)
  const visible = (
    categorized ? ranked.filter((item) => item.value > 0) : ranked
  ).slice(0, 7)
  const remaining =
    categorized - visible.reduce((sum, item) => sum + item.value, 0)
  const items =
    remaining > 0
      ? [
          ...visible,
          {
            key: remainingCategoriesKey,
            label: "Other categories",
            value: remaining,
            color: "var(--muted-foreground)",
          },
        ]
      : visible

  return {
    items,
    visible,
    categoryCount: ranked.filter((item) => item.value > 0).length,
  }
}

export type CategorySummary = ReturnType<typeof summarizeCategories>
