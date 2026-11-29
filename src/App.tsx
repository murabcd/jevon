import { play } from "cuelume";
import { type ChangeEvent, useMemo, useRef } from "react";
import { CompletionSummary } from "@/components/completion-summary";
import { DashboardCharts } from "@/components/dashboard-charts";
import { FileLine } from "@/components/file-line";
import { PaperStack } from "@/components/paper-stack";
import { useClassifier } from "@/hooks/use-classifier";
import { summarizeCategories } from "@/lib/dashboard-data";
import type { DashboardMode } from "@/lib/dashboard-session";
import { cn } from "@/lib/utils";

function RunFeedback({
	mode,
	jev,
	comparison,
	comparisonError,
	error,
}: {
	mode: DashboardMode;
	jev: boolean | null;
	comparison: boolean | null;
	comparisonError: string;
	error: string;
}) {
	const message =
		error ||
		(jev === false ? "Set TYPESAFE_API_KEY in .env.local." : "") ||
		(mode === "compare" ? comparisonError : "");
	if (message)
		return (
			<p className="inline-error" role="alert">
				{message}
			</p>
		);
	if (mode === "compare" && comparison === false)
		return (
			<p className="setup-note">
				Add your endpoint and model in comparison settings to start.
			</p>
		);
	return null;
}

export default function App() {
	const inputRef = useRef<HTMLInputElement>(null);
	const landingSoundPending = useRef(false);
	const jevTarget = useRef<HTMLDivElement>(null);
	const comparisonTarget = useRef<HTMLDivElement>(null);
	const classifier = useClassifier();
	const {
		fileName,
		mode,
		rows,
		availableRows,
		categories,
		snapshots,
		running,
		error,
		configured,
		comparisonConfigured,
	} = classifier;
	const summary = useMemo(() => {
		const counts = Object.fromEntries(
			categories.map((category) => [
				category,
				(snapshots.jev.counts[category] ?? 0) +
					(mode === "compare"
						? (snapshots.comparison.counts[category] ?? 0)
						: 0),
			]),
		);
		return summarizeCategories(
			categories,
			counts,
			snapshots.jev.categorized +
				(mode === "compare" ? snapshots.comparison.categorized : 0),
		);
	}, [categories, snapshots, mode]);
	const complete =
		rows.length > 0 &&
		snapshots.jev.processed === rows.length &&
		(mode === "jev" || snapshots.comparison.processed === rows.length) &&
		!running;
	const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
		const file = event.currentTarget.files?.[0];
		event.currentTarget.value = "";
		landingSoundPending.current = false;
		const loaded = await classifier.chooseFile(file);
		if (!loaded) return;
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
			play("success", { volume: 0.28 });
			return;
		}
		landingSoundPending.current = true;
	};

	return (
		<main className="reference-screen">
			<div className={cn("visualizer", mode === "jev" && "visualizer-single")}>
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
						onChange={handleFileChange}
					/>
					{complete ? (
						<CompletionSummary
							items={summary.items}
							total={rows.length}
							rows={rows}
							jev={snapshots.jev}
							comparison={snapshots.comparison}
							comparisonName={classifier.comparisonInfo?.name ?? "Comparison"}
							mode={mode}
							onCompareAnother={classifier.reset}
						/>
					) : (
						<>
							<PaperStack
								rows={rows}
								snapshots={snapshots}
								mode={mode}
								jevTarget={jevTarget}
								comparisonTarget={comparisonTarget}
								running={running}
								onTopCardLanded={() => {
									if (!landingSoundPending.current) return;
									landingSoundPending.current = false;
									play("success", { volume: 0.28 });
								}}
							/>
							<FileLine
								fileName={fileName}
								mode={mode}
								sampled={rows.length}
								available={availableRows}
								running={running}
								canStart={
									configured === true &&
									(mode === "jev" || comparisonConfigured === true) &&
									categories.length >= 2 &&
									categories.length <= 100
								}
								onUpload={() => inputRef.current?.click()}
								onReset={classifier.reset}
								onStop={classifier.stop}
								onStart={() => void classifier.run()}
							/>
						</>
					)}
					<RunFeedback
						mode={mode}
						jev={configured}
						comparison={comparisonConfigured}
						comparisonError={classifier.comparisonError}
						error={error}
					/>
				</section>
				<DashboardCharts
					mode={mode}
					running={running}
					onModeChange={classifier.selectMode}
					sampleSize={classifier.sampleSize}
					canChangeSampleSize={classifier.canChangeSampleSize}
					needsReupload={classifier.needsReuploadForSampleSize}
					hasFile={fileName !== null}
					onSampleSizeChange={classifier.changeSampleSize}
					onUpload={() => inputRef.current?.click()}
					total={rows.length}
					jev={snapshots.jev}
					comparison={snapshots.comparison}
					comparisonInfo={classifier.comparisonInfo}
					labels={categories}
					jevTarget={jevTarget}
					comparisonTarget={comparisonTarget}
				/>
			</div>
		</main>
	);
}
