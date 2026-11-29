import { play } from "cuelume";
import { Check, CircleAlert, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import type { Snapshot } from "@/lib/classification-snapshot";
import type { ComparisonRow } from "@/lib/comparison-sample";
import type { CategoryItem } from "@/lib/dashboard-data";
import type { DashboardMode } from "@/lib/dashboard-session";

const number = new Intl.NumberFormat("en-US");

export function CompletionSummary({
	items,
	total,
	rows,
	jev,
	comparison,
	comparisonName,
	mode,
	onCompareAnother,
}: {
	items: CategoryItem[];
	total: number;
	rows: ComparisonRow[];
	jev: Snapshot;
	comparison: Snapshot;
	comparisonName: string;
	mode: DashboardMode;
	onCompareAnother: () => void;
}) {
	const hasFailures = Boolean(
		jev.failed ||
			jev.failureMessage ||
			(mode === "compare" && (comparison.failed || comparison.failureMessage)),
	);
	const agreement = rows.filter(
		(_, index) =>
			jev.results[index] && jev.results[index] === comparison.results[index],
	).length;
	const jevMatches = rows.filter(
		(row, index) => jev.results[index] === row.reference,
	).length;
	const comparisonMatches = rows.filter(
		(row, index) => comparison.results[index] === row.reference,
	).length;
	const visibleLabels = new Set(
		items
			.filter((item) => item.key !== "remaining-categories")
			.map((item) => item.label),
	);
	const countFor = (item: CategoryItem, snapshot: Snapshot) =>
		item.key === "remaining-categories"
			? snapshot.categorized -
				[...visibleLabels].reduce(
					(sum, label) => sum + (snapshot.counts[label] ?? 0),
					0,
				)
			: (snapshot.counts[item.label] ?? 0);
	return (
		<div className="completion-summary">
			<div className="summary-heading">
				{hasFailures ? (
					<CircleAlert aria-hidden="true" />
				) : (
					<Check aria-hidden="true" />
				)}
				<h2>
					{hasFailures
						? mode === "compare"
							? "Comparison incomplete"
							: "Classification incomplete"
						: `${number.format(total)} messages ${mode === "compare" ? "compared" : "sorted"}`}
				</h2>
			</div>
			<dl className="summary-stats">
				<div>
					<dt>Jev</dt>
					<dd>
						{number.format(jev.categorized)} / {number.format(total)}
					</dd>
				</div>
				{mode === "compare" && (
					<>
						<div>
							<dt title={comparisonName}>{comparisonName}</dt>
							<dd>
								{number.format(comparison.categorized)} / {number.format(total)}
							</dd>
						</div>
						<div>
							<dt>Agreement</dt>
							<dd>
								{number.format(agreement)} / {number.format(total)}
							</dd>
						</div>
					</>
				)}
				<div>
					<dt>Matches sheet label</dt>
					<dd>
						{mode === "compare"
							? `Jev ${number.format(jevMatches)} · ${comparisonName} ${number.format(comparisonMatches)}`
							: number.format(jevMatches)}
					</dd>
				</div>
			</dl>
			<div className="summary-table-scroll">
				<Table className="summary-table">
					<TableHeader>
						<TableRow>
							<TableHead>Category</TableHead>
							<TableHead className="text-right">Jev</TableHead>
							{mode === "compare" && (
								<TableHead className="text-right" title={comparisonName}>
									{comparisonName}
								</TableHead>
							)}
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
								{mode === "compare" && (
									<TableCell className="text-right tabular-nums">
										{number.format(countFor(item, comparison))}
									</TableCell>
								)}
							</TableRow>
						))}
					</TableBody>
				</Table>
			</div>
			<Button
				variant="ghost"
				className="summary-restart"
				onClick={() => {
					play("press", { volume: 0.2 });
					onCompareAnother();
				}}
			>
				<RotateCcw data-icon="inline-start" />
				{mode === "compare" ? "Compare another" : "Sort another"}
			</Button>
		</div>
	);
}
