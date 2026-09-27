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

function configurationError(
	mode: DashboardMode,
	jev: boolean | null,
	dify: boolean | null,
) {
	const missing: string[] = [];
	if (jev === false) missing.push("TYPESAFE_API_KEY");
	if (mode === "compare" && dify === false)
		missing.push("DIFY_API_KEY", "DIFY_BASE_URL");
	return missing.length ? `Set ${missing.join(", ")} in .env.local.` : "";
}

export default function App() {
	const inputRef = useRef<HTMLInputElement>(null);
	const landingSoundPending = useRef(false);
	const jevTarget = useRef<HTMLDivElement>(null);
	const difyTarget = useRef<HTMLDivElement>(null);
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
		difyConfigured,
	} = classifier;
	const summary = useMemo(() => {
		const counts = Object.fromEntries(
			categories.map((category) => [
				category,
				(snapshots.jev.counts[category] ?? 0) +
					(mode === "compare" ? (snapshots.dify.counts[category] ?? 0) : 0),
			]),
		);
		return summarizeCategories(
			categories,
			counts,
			snapshots.jev.categorized +
				(mode === "compare" ? snapshots.dify.categorized : 0),
		);
	}, [categories, snapshots, mode]);
	const complete =
		rows.length > 0 &&
		snapshots.jev.processed === rows.length &&
		(mode === "jev" || snapshots.dify.processed === rows.length) &&
		!running;
	const inlineError =
		error || configurationError(mode, configured, difyConfigured);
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
							dify={snapshots.dify}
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
								difyTarget={difyTarget}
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
									(mode === "jev" || difyConfigured === true) &&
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
					{inlineError && (
						<p className="inline-error" role="alert">
							{inlineError}
						</p>
					)}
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
					dify={snapshots.dify}
					labels={categories}
					jevTarget={jevTarget}
					difyTarget={difyTarget}
				/>
			</div>
		</main>
	);
}
