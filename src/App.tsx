import { useMemo, useRef } from "react"
import { Check, RotateCcw, Play, Square, Upload } from "lucide-react"
import { DashboardCharts } from "@/components/dashboard-charts"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useClassifier, type Snapshot } from "@/hooks/use-classifier"
import { summarizeCategories, type CategoryItem } from "@/lib/dashboard-data"
import type { SourceRow } from "@/lib/workbook"
import type { ComparisonRow } from "@/lib/comparison-sample"

const number = new Intl.NumberFormat("en-US")

function configurationError(jev: boolean | null, dify: boolean | null) {
  const missing: string[] = []
  if (jev === false) missing.push("TYPESAFE_API_KEY")
  if (dify === false) missing.push("DIFY_API_KEY", "DIFY_BASE_URL")
  return missing.length ? `Set ${missing.join(", ")} in .env.local.` : ""
}

function CompletionSummary({
  items,
  total,
  rows,
  jev,
  dify,
  onSortAnother,
}: {
  items: CategoryItem[]
  total: number
  rows: ComparisonRow[]
  jev: Snapshot
  dify: Snapshot
  onSortAnother: () => void
}) {
  const agreement = rows.filter(
    (_, index) =>
      jev.results[index] && jev.results[index] === dify.results[index]
  ).length
  const jevMatches = rows.filter(
    (row, index) => jev.results[index] === row.reference
  ).length
  const difyMatches = rows.filter(
    (row, index) => dify.results[index] === row.reference
  ).length
  const visibleLabels = new Set(
    items
      .filter((item) => item.key !== "remaining-categories")
      .map((item) => item.label)
  )
  const countFor = (item: CategoryItem, snapshot: Snapshot) =>
    item.key === "remaining-categories"
      ? snapshot.categorized -
        [...visibleLabels].reduce(
          (sum, label) => sum + (snapshot.counts[label] ?? 0),
          0
        )
      : (snapshot.counts[item.label] ?? 0)
  return (
    <div className="completion-summary">
      <div className="summary-heading">
        <Check aria-hidden="true" />
        <h2>{number.format(total)} messages compared</h2>
      </div>
      <dl className="summary-stats">
        <div>
          <dt>Jev</dt>
          <dd>
            {number.format(jev.categorized)} / {number.format(total)}
          </dd>
        </div>
        <div>
          <dt>Dify</dt>
          <dd>
            {number.format(dify.categorized)} / {number.format(total)}
          </dd>
        </div>
        <div>
          <dt>Agreement</dt>
          <dd>
            {number.format(agreement)} / {number.format(total)}
          </dd>
        </div>
        <div>
          <dt>Matches sheet label</dt>
          <dd>
            Jev {number.format(jevMatches)} · Dify {number.format(difyMatches)}
          </dd>
        </div>
      </dl>
      <div className="summary-table-scroll">
        <Table className="summary-table">
          <TableHeader>
            <TableRow>
              <TableHead>Category</TableHead>
              <TableHead className="text-right">Jev</TableHead>
              <TableHead className="text-right">Dify</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.key}>
                <TableCell title={item.label}>
                  <span className="summary-category">
                    <span
                      className="legend-swatch"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="summary-category-label">{item.label}</span>
                  </span>
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {number.format(countFor(item, jev))}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {number.format(countFor(item, dify))}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Button
        variant="ghost"
        className="summary-restart"
        onClick={onSortAnother}
      >
        <RotateCcw data-icon="inline-start" />
        Compare another
      </Button>
    </div>
  )
}

function PaperStack({
  rows,
  snapshot,
  running,
}: {
  rows: SourceRow[]
  snapshot: Snapshot
  running: boolean
}) {
  const remaining = Math.max(rows.length - snapshot.processed, 0)
  const layers = rows.length
    ? Math.max(remaining ? 1 : 0, Math.round((remaining / rows.length) * 45))
    : 45
  return (
    <div
      className="paper-stage"
      aria-label={`${number.format(remaining)} messages remaining`}
    >
      <div className="paper-stack" aria-hidden="true">
        {Array.from({ length: layers }, (_, index) => (
          <span
            key={index}
            className="paper-layer"
            style={{ bottom: `${index * 3.2}px` }}
          />
        ))}
      </div>
      {rows.length > 0 && remaining > 0 && (
        <div className="paper-fan" aria-hidden="true">
          {[2, 1, 0].map((offset) => {
            const row =
              rows[Math.min(snapshot.processed + offset, rows.length - 1)]
            return (
              <Card
                key={`${row.sheetRow}-${offset}`}
                className="paper-card"
                style={{
                  transform: `translate(${offset * 18}px, ${-offset * 9}px) rotate(${offset * 2}deg)`,
                }}
              >
                <CardHeader>
                  <CardDescription>
                    ROW {number.format(row.sheetRow)}
                  </CardDescription>
                  <CardTitle>{row.message}</CardTitle>
                </CardHeader>
                <CardContent>
                  <Badge variant="outline">PENDING</Badge>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
      {running &&
        snapshot.flights.map((flight) => (
          <Card
            key={flight.id}
            className="paper-card paper-flying"
            aria-hidden="true"
          >
            <CardHeader>
              <CardDescription>CLASSIFIED</CardDescription>
              <CardTitle>{flight.message}</CardTitle>
            </CardHeader>
            <CardContent>
              <Badge variant="outline">{flight.category}</Badge>
            </CardContent>
          </Card>
        ))}
    </div>
  )
}

export default function App() {
  const inputRef = useRef<HTMLInputElement>(null)
  const classifier = useClassifier()
  const {
    workbook,
    rows,
    availableRows,
    categories,
    snapshots,
    running,
    error,
    configured,
    difyConfigured,
  } = classifier
  const summary = useMemo(() => {
    const counts = Object.fromEntries(
      categories.map((category) => [
        category,
        (snapshots.jev.counts[category] ?? 0) +
          (snapshots.dify.counts[category] ?? 0),
      ])
    )
    return summarizeCategories(
      categories,
      counts,
      snapshots.jev.categorized + snapshots.dify.categorized
    )
  }, [categories, snapshots])
  const complete =
    rows.length > 0 &&
    snapshots.jev.processed === rows.length &&
    snapshots.dify.processed === rows.length &&
    !running
  const inlineError = error || configurationError(configured, difyConfigured)

  return (
    <main className="reference-screen">
      <div className="visualizer">
        <section
          className="paper-column"
          aria-label={complete ? "Classification summary" : "Message stack"}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xls"
            className="sr-only"
            aria-label="Upload Excel file"
            onChange={(event) => {
              void classifier.chooseFile(event.target.files?.[0])
              event.target.value = ""
            }}
          />
          {complete ? (
            <CompletionSummary
              items={summary.items}
              total={rows.length}
              rows={rows}
              jev={snapshots.jev}
              dify={snapshots.dify}
              onSortAnother={() => inputRef.current?.click()}
            />
          ) : (
            <>
              <PaperStack
                rows={rows}
                snapshot={snapshots.jev}
                running={running}
              />
              <div className="file-line">
                <span className="file-label" title={workbook?.fileName}>
                  {workbook?.fileName ?? "Excel file"}
                </span>
                <span>
                  · {number.format(rows.length)} of{" "}
                  {number.format(availableRows)} sampled
                </span>
                <div className="file-actions">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label="Upload Excel file"
                    title="Upload Excel file"
                    onClick={() => inputRef.current?.click()}
                    disabled={running}
                  >
                    <Upload data-icon="inline-start" />
                  </Button>
                  {rows.length > 0 &&
                    (running ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label="Stop comparison"
                        title="Stop comparison"
                        onClick={classifier.stop}
                      >
                        <Square data-icon="inline-start" />
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label="Start comparison"
                        title="Start comparison"
                        disabled={
                          configured !== true ||
                          difyConfigured !== true ||
                          categories.length < 2 ||
                          categories.length > 100
                        }
                        onClick={() => void classifier.run()}
                      >
                        <Play data-icon="inline-start" />
                      </Button>
                    ))}
                </div>
              </div>
            </>
          )}
          {inlineError && (
            <p className="inline-error" role="alert">
              {inlineError}
            </p>
          )}
        </section>
        <DashboardCharts
          total={rows.length}
          jev={snapshots.jev}
          dify={snapshots.dify}
          labels={categories}
        />
      </div>
    </main>
  )
}
