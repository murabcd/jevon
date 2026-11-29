import NumberFlow from "@number-flow/react";
import { type RefObject, Suspense } from "react";
import useSWR from "swr";
import { ComparisonSettings } from "@/components/comparison-settings";
import { SampleSettings } from "@/components/sample-settings";
import {
	type ChartConfig,
	ChartContainer,
	ChartTooltipContent,
} from "@/components/ui/chart";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useChartLibrary } from "@/lib/chart-library";
import type { Snapshot } from "@/lib/classification-snapshot";
import {
	type CategorySummary,
	remainingCategoriesKey,
	summarizeCategories,
} from "@/lib/dashboard-data";
import type { DashboardMode } from "@/lib/dashboard-session";
import type { ComparisonInfo } from "@/lib/provider-status";
import { cn } from "@/lib/utils";

const number = new Intl.NumberFormat("en-US");
function failureSummary(message = ""): string {
	if (/429|too many requests|rate.?limit/i.test(message))
		return "Rate limit reached. Try again later.";
	if (/503|high demand|overload|unavailable/i.test(message))
		return "Model busy. Try again later.";
	if (/401|403|api.?key|unauthorized|permission/i.test(message))
		return "Check your API key and permissions.";
	if (/timeout|timed out|abort/i.test(message))
		return "Request timed out. Try again.";
	return "Request failed. Try again.";
}
function formatShare(value: number, total: number): string {
	if (value === 0 || total === 0) return "0%";
	const percent = (value / total) * 100;
	return percent < 1 ? "<1%" : `${Math.round(percent)}%`;
}
const dollars = new Intl.NumberFormat("en-US", {
	style: "currency",
	currency: "USD",
	minimumFractionDigits: 4,
	maximumFractionDigits: 8,
});
const rubles = new Intl.NumberFormat("en-US", {
	minimumFractionDigits: 2,
	maximumFractionDigits: 4,
});
const numberFlowTiming = {
	duration: 260,
	easing: "cubic-bezier(0.23, 1, 0.32, 1)",
};
const confidenceRanges = ["0–49%", "50–79%", "80–100%"];
const legendPlaceholderRows = Array.from({ length: 8 }, (_, index) => ({
	id: `legend-placeholder-${index}`,
	label: index === 7 ? "Other categories" : `Category ${index + 1}`,
	color: index === 7 ? "var(--muted-foreground)" : `var(--chart-${index + 1})`,
}));
const placeholderBarData = confidenceRanges.map((part) => ({
	part,
	placeholder: 1,
}));
const placeholderChartConfig = {
	placeholder: { label: "Placeholder", color: "var(--muted)" },
} satisfies ChartConfig;

type UsdRubRate = { rate: number; date: string };

async function fetchUsdRubRate(url: string): Promise<UsdRubRate> {
	const response = await fetch(url);
	if (!response.ok) throw new Error("USD/RUB rate is unavailable");
	const data: unknown = await response.json();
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
		throw new Error("The USD/RUB rate response is invalid");
	}
	return { rate: data.rate, date: data.date };
}

function ProviderCost({
	description,
	snapshot,
	usdRub,
}: {
	description: string;
	snapshot: Snapshot;
	usdRub?: UsdRubRate;
}) {
	if (snapshot.categorized === 0) return null;
	const complete = snapshot.priced === snapshot.processed;
	const coverage = complete
		? ""
		: ` Usage available for ${snapshot.priced} of ${snapshot.processed} processed rows.`;
	const conversion = usdRub
		? ` RUB converted at the Bank of Russia rate on ${usdRub.date}: 1 USD = ${usdRub.rate} RUB.`
		: "";
	return (
		<span
			className="provider-cost"
			title={`${description}${coverage}${conversion}`}
		>
			{snapshot.priced > 0 ? (
				<>
					{dollars.format(snapshot.costUsd)}
					{usdRub && (
						<>
							<span className="cost-separator">·</span>₽
							{rubles.format(snapshot.costUsd * usdRub.rate)}
						</>
					)}
				</>
			) : (
				"—"
			)}
		</span>
	);
}

function LegendPlaceholder() {
	return (
		<div className="legend legend-empty" aria-hidden="true">
			{legendPlaceholderRows.map((row) => (
				<div className="legend-row" key={row.id}>
					<span
						className="legend-swatch"
						style={{ backgroundColor: row.color }}
					/>
					<span className="legend-label">{row.label}</span>
					<span className="legend-value">0</span>
					<span className="legend-percent">0%</span>
				</div>
			))}
		</div>
	);
}

function BarsPlaceholder() {
	const { BarChart, XAxis, YAxis, Bar } = useChartLibrary();
	return (
		<ChartContainer
			config={placeholderChartConfig}
			className="bars-chart"
			aria-hidden="true"
		>
			<BarChart
				data={placeholderBarData}
				barCategoryGap="62%"
				margin={{ top: 18, right: 0, left: 4, bottom: 2 }}
			>
				<XAxis
					dataKey="part"
					tickLine={false}
					axisLine={{ stroke: "var(--border)" }}
					tickMargin={10}
				/>
				<YAxis hide domain={[0, 1.6]} />
				<Bar
					dataKey="placeholder"
					fill="var(--color-placeholder)"
					barSize={52}
					radius={[4, 4, 0, 0]}
					isAnimationActive={false}
				/>
			</BarChart>
		</ChartContainer>
	);
}

function DonutChart({
	config,
	data,
}: {
	config: ChartConfig;
	data: { category: string; value: number; fill: string }[];
}) {
	const { PieChart, Pie, Tooltip } = useChartLibrary();
	return (
		<ChartContainer config={config} className="donut-chart">
			<PieChart accessibilityLayer>
				<Tooltip cursor={false} content={<ChartTooltipContent hideLabel />} />
				<Pie
					data={data}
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
	);
}

function Distribution({
	name,
	costDescription,
	total,
	snapshot,
	categories,
	targetRef,
	usdRub,
	running,
}: {
	name: string;
	costDescription: string;
	total: number;
	snapshot: Snapshot;
	categories: CategorySummary;
	targetRef: RefObject<HTMLDivElement | null>;
	usdRub?: UsdRubRate;
	running: boolean;
}) {
	const chartConfig = {
		...Object.fromEntries(
			categories.items.map((item) => [
				item.key,
				{ label: item.label, color: item.color },
			]),
		),
		remaining: { label: "Remaining", color: "var(--muted)" },
	} satisfies ChartConfig;
	const remaining = Math.max(total - snapshot.categorized, 0);
	const pieData = [
		...categories.items.map((item) => ({
			category: item.key,
			value: item.value,
			fill: `var(--color-${item.key})`,
		})),
		...(remaining > 0
			? [
					{
						category: "remaining",
						value: remaining,
						fill: "var(--color-remaining)",
					},
				]
			: []),
	];
	return (
		<section
			className="provider-distribution"
			aria-label={`${name} classification`}
		>
			<div className="provider-heading">
				<span className="provider-name" title={name}>
					{name}
				</span>
				<ProviderCost
					description={costDescription}
					snapshot={snapshot}
					usdRub={usdRub}
				/>
			</div>
			<div className="distribution">
				<div className="donut-wrap" ref={targetRef}>
					{snapshot.categorized > 0 ? (
						<Suspense
							fallback={
								<div className="donut-loading-ring" aria-hidden="true" />
							}
						>
							<DonutChart config={chartConfig} data={pieData} />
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
					<div
						className={cn(
							"legend",
							snapshot.categorized === 0 && "legend-empty",
						)}
					>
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
									{formatShare(item.value, total)}
								</span>
							</div>
						))}
					</div>
				) : (
					<LegendPlaceholder />
				)}
			</div>
			{snapshot.failed > 0 || snapshot.failureMessage ? (
				<p
					className="provider-feedback provider-error"
					role="alert"
					aria-label={`${name}: ${snapshot.failed > 0 ? `${number.format(snapshot.failed)} failed` : "Run incomplete"}. ${failureSummary(snapshot.failureMessage)}`}
					title={snapshot.failureMessage}
				>
					{snapshot.failed > 0
						? `${number.format(snapshot.failed)} failed`
						: "Run incomplete"}{" "}
					· {failureSummary(snapshot.failureMessage)}
				</p>
			) : running && snapshot.processed === 0 ? (
				<p className="provider-feedback" role="status">
					Waiting for {name} to return its first result…
				</p>
			) : null}
		</section>
	);
}

function ConfidenceBars({
	config,
	data,
	items,
}: {
	config: ChartConfig;
	data: Record<string, string | number>[];
	items: CategorySummary["items"];
}) {
	const { BarChart, BarStack, CartesianGrid, XAxis, Bar, Tooltip } =
		useChartLibrary();
	return (
		<ChartContainer config={config} className="bars-chart">
			<BarChart
				data={data}
				accessibilityLayer
				barCategoryGap="62%"
				margin={{ top: 18, right: 0, left: 4, bottom: 2 }}
			>
				<CartesianGrid vertical={false} />
				<XAxis
					dataKey="part"
					tickLine={false}
					axisLine={false}
					tickMargin={10}
				/>
				<Tooltip content={<ChartTooltipContent hideLabel />} />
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
	);
}

export function DashboardCharts({
	mode,
	running,
	onModeChange,
	sampleSize,
	canChangeSampleSize,
	needsReupload,
	hasFile,
	onSampleSizeChange,
	onUpload,
	total,
	jev,
	comparison,
	comparisonInfo,
	labels,
	jevTarget,
	comparisonTarget,
}: {
	mode: DashboardMode;
	running: boolean;
	onModeChange: (mode: DashboardMode) => void;
	sampleSize: number;
	canChangeSampleSize: boolean;
	needsReupload: boolean;
	hasFile: boolean;
	onSampleSizeChange: (size: number) => void;
	onUpload: () => void;
	total: number;
	jev: Snapshot;
	comparison: Snapshot;
	comparisonInfo: ComparisonInfo | null;
	labels: string[];
	jevTarget: RefObject<HTMLDivElement | null>;
	comparisonTarget: RefObject<HTMLDivElement | null>;
}) {
	const { data: usdRub } = useSWR("/api/fx", fetchUsdRubRate, {
		refreshInterval: 60 * 60 * 1000,
	});
	const jevCategories = summarizeCategories(
		labels,
		jev.counts,
		jev.categorized,
	);
	const comparisonCategories = summarizeCategories(
		labels,
		comparison.counts,
		comparison.categorized,
	);
	const chartConfig = Object.fromEntries(
		jevCategories.items.map((item) => [
			item.key,
			{ label: item.label, color: item.color },
		]),
	) satisfies ChartConfig;
	const confidenceCount = jev.confidenceBuckets.reduce(
		(sum, bucket) =>
			sum +
			Object.values(bucket).reduce(
				(bucketTotal, count) => bucketTotal + count,
				0,
			),
		0,
	);
	const barData = confidenceRanges.map((part, index) => {
		const bucket = jev.confidenceBuckets[index] ?? {};
		return {
			part,
			...Object.fromEntries(
				jevCategories.visible.map((item) => [
					item.key,
					bucket[item.label] ?? 0,
				]),
			),
			[remainingCategoriesKey]: Object.entries(bucket).reduce(
				(sum, [label, count]) =>
					jevCategories.visible.some((item) => item.label === label)
						? sum
						: sum + count,
				0,
			),
		};
	});

	return (
		<section className="charts-column" aria-label="Categorization results">
			<div className="charts-heading">
				<div className="chart-title">Messages</div>
				<div className="chart-controls">
					{mode === "compare" && <ComparisonSettings running={running} />}
					<SampleSettings
						sampleSize={sampleSize}
						canChangeSampleSize={canChangeSampleSize}
						needsReupload={needsReupload}
						hasFile={hasFile}
						running={running}
						onSampleSizeChange={onSampleSizeChange}
						onUpload={onUpload}
					/>
					<ToggleGroup
						type="single"
						value={mode}
						onValueChange={(value) => {
							if (value === "jev" || value === "compare") onModeChange(value);
						}}
						variant="outline"
						size="sm"
						spacing={0}
						disabled={running}
						aria-label="Classification mode"
					>
						<ToggleGroupItem value="jev">Jev</ToggleGroupItem>
						<ToggleGroupItem
							value="compare"
							aria-label={`Compare Jev with ${comparisonInfo?.name ?? "another classifier"}`}
						>
							Compare
						</ToggleGroupItem>
					</ToggleGroup>
				</div>
			</div>
			<div
				className={cn(
					"comparison-distributions",
					mode === "jev" && "single-provider",
				)}
			>
				<Distribution
					name="Jev"
					costDescription="Estimated at TypeSafe's published $0.042 per million input tokens; output is free."
					total={total}
					snapshot={jev}
					categories={jevCategories}
					targetRef={jevTarget}
					usdRub={usdRub}
					running={running}
				/>
				<div
					className="comparison-panel"
					aria-hidden={mode === "jev"}
					inert={mode === "jev"}
				>
					<Distribution
						name={comparisonInfo?.name ?? "Comparison"}
						costDescription={
							comparisonInfo?.costDescription ??
							"Cost is unavailable until a comparison backend reports it."
						}
						total={total}
						snapshot={comparison}
						categories={comparisonCategories}
						targetRef={comparisonTarget}
						usdRub={usdRub}
						running={running}
					/>
				</div>
			</div>
			<div className="bars-title">
				<div className="chart-title">Confidence</div>
				<div className="provider-name">Jev</div>
			</div>
			<div
				className={cn(
					"bars-wrap",
					mode === "jev" && "bars-wrap-single",
					confidenceCount === 0 && jev.categorized === 0 && "bars-wrap-empty",
				)}
			>
				<Suspense fallback={<div className="bars-chart" aria-hidden="true" />}>
					{confidenceCount > 0 ? (
						<ConfidenceBars
							config={chartConfig}
							data={barData}
							items={jevCategories.items}
						/>
					) : jev.categorized > 0 ? (
						<p className="bars-message">
							Run classification again to see confidence
						</p>
					) : (
						<BarsPlaceholder />
					)}
				</Suspense>
			</div>
		</section>
	);
}
