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

const number = new Intl.NumberFormat("en-US")

function CompletionSummary({
  items,
  categorized,
  categoryCount,
  failed,
  onSortAnother,
}: {
  items: CategoryItem[]
  categorized: number
  categoryCount: number
  failed: number
  onSortAnother: () => void
}) {
  return (
    <div className="completion-summary">
      <div className="summary-heading">
        <Check aria-hidden="true" />
        <h2>{number.format(categorized)} messages sorted</h2>
      </div>
      <dl className="summary-stats">
        <div>
          <dt>Categories</dt>
          <dd>{number.format(categoryCount)}</dd>
        </div>
        <div>
          <dt>Failed</dt>
          <dd>{number.format(failed)}</dd>
        </div>
      </dl>
      <div className="summary-table-scroll">
        <Table className="summary-table">
          <TableHeader>
            <TableRow>
              <TableHead>Category</TableHead>
              <TableHead className="text-right">Count</TableHead>
              <TableHead className="text-right">Share</TableHead>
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
                  {number.format(item.value)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {categorized
                    ? `${Math.round((item.value / categorized) * 100)}%`
                    : "0%"}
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
        Sort another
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
  const { workbook, rows, categories, snapshot, running, error, configured } =
    classifier
  const summary = useMemo(
    () =>
      summarizeCategories(categories, snapshot.counts, snapshot.categorized),
    [categories, snapshot.counts, snapshot.categorized]
  )
  const complete =
    rows.length > 0 && snapshot.processed === rows.length && !running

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
              categorized={snapshot.categorized}
              categoryCount={summary.categoryCount}
              failed={snapshot.failed}
              onSortAnother={() => inputRef.current?.click()}
            />
          ) : (
            <>
              <PaperStack rows={rows} snapshot={snapshot} running={running} />
              <div className="file-line">
                <span className="file-label" title={workbook?.fileName}>
                  {workbook?.fileName ?? "Excel file"}
                </span>
                <span>
                  · {number.format(snapshot.processed)} /{" "}
                  {number.format(rows.length)}
                  {snapshot.failed > 0
                    ? ` · ${number.format(snapshot.failed)} failed`
                    : ""}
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
                        aria-label="Stop classification"
                        title="Stop classification"
                        onClick={classifier.stop}
                      >
                        <Square data-icon="inline-start" />
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label="Start classification"
                        title="Start classification"
                        disabled={
                          configured !== true ||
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
          {configured === false && (
            <p className="inline-error">Set TYPESAFE_API_KEY in .env.local.</p>
          )}
          {error && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}
        </section>
        <DashboardCharts
          total={rows.length}
          snapshot={snapshot}
          categories={summary}
        />
      </div>
    </main>
  )
}
