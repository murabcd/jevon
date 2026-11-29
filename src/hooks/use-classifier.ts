import { useEffect, useRef, useState } from "react";
import { useProviderStatus } from "@/hooks/use-provider-status";
import {
	copySnapshot,
	createSnapshotPair,
} from "@/lib/classification-snapshot";
import {
	comparisonSample,
	comparisonSampleSize,
	maxComparisonSampleSize,
} from "@/lib/comparison-sample";
import {
	type DashboardMode,
	type DashboardSession,
	loadDashboard,
	loadMode,
	saveDashboard,
	saveMode,
} from "@/lib/dashboard-session";
import type { ComparisonInfo } from "@/lib/provider-status";
import {
	readClassificationStream,
	type StreamEvent,
} from "@/lib/stream-events";
import {
	categoryLabels,
	type ParsedWorkbook,
	parseWorkbook,
	sourceRows,
} from "@/lib/workbook";

type Provider = "jev" | "comparison";
export function useClassifier() {
	const [restored] = useState(loadDashboard);
	const [session, setSession] = useState<DashboardSession | null>(
		restored?.session ?? null,
	);
	const [snapshots, setSnapshots] = useState(
		restored?.snapshots ?? createSnapshotPair,
	);
	const [comparisonInfo, setComparisonInfo] = useState<ComparisonInfo | null>(
		restored?.comparisonInfo ?? null,
	);
	const [mode, setMode] = useState<DashboardMode>(() =>
		loadMode(restored !== null),
	);
	const [running, setRunning] = useState(false);
	const [error, setError] = useState("");
	const [sampleSize, setSampleSize] = useState(
		restored?.session.rows.length ?? comparisonSampleSize,
	);
	const [parsedWorkbook, setParsedWorkbook] = useState<ParsedWorkbook | null>(
		null,
	);
	const {
		configured,
		comparisonConfigured,
		comparisonInfo: currentComparison,
		comparisonError,
		error: statusError,
	} = useProviderStatus();
	const rows = session?.rows ?? [];
	const availableRows = session?.availableRows ?? 0;
	const categories = session?.categories ?? [];
	const abortRef = useRef<AbortController | null>(null);

	useEffect(() => {
		saveDashboard(session, snapshots, comparisonInfo);
	}, [session, snapshots, comparisonInfo]);

	async function chooseFile(file?: File): Promise<boolean> {
		if (!file) return false;
		setError("");
		setSession(null);
		setSnapshots(createSnapshotPair());
		setComparisonInfo(null);
		setParsedWorkbook(null);
		try {
			const parsed = await parseWorkbook(file);
			setParsedWorkbook(parsed);
			const labels = categoryLabels(parsed, parsed.defaultCategoryColumn);
			const sampledRows = comparisonSample(parsed, sampleSize);
			const hasCategories =
				labels.length >= 2 &&
				parsed.defaultCategoryColumn !== parsed.defaultColumn;
			setSession({
				fileName: parsed.fileName,
				rows: sampledRows,
				availableRows: sourceRows(parsed, parsed.defaultColumn).length,
				categories:
					parsed.defaultCategoryColumn === parsed.defaultColumn ? [] : labels,
			});
			if (!hasCategories) {
				setError("Could not detect a category column in the first sheet");
			}
			return hasCategories && sampledRows.length > 0;
		} catch (caught) {
			setParsedWorkbook(null);
			setSession(null);
			setError(
				caught instanceof Error ? caught.message : "Could not open file",
			);
			return false;
		}
	}

	function changeSampleSize(nextSize: number) {
		if (
			abortRef.current ||
			!Number.isInteger(nextSize) ||
			nextSize < 1 ||
			nextSize > maxComparisonSampleSize
		) {
			return;
		}
		setSampleSize(nextSize);
		if (parsedWorkbook) {
			setSession((current) =>
				current
					? {
							...current,
							rows: comparisonSample(parsedWorkbook, nextSize),
						}
					: null,
			);
			setSnapshots(createSnapshotPair());
			setComparisonInfo(null);
			setError("");
		}
	}

	async function run() {
		if (!rows.length || abortRef.current) return;
		if (mode === "compare" && !currentComparison) {
			setError(
				comparisonError ||
					"Configure a comparison backend to use Compare mode.",
			);
			return;
		}
		if (categories.length < 2 || categories.length > 100) {
			setError("The sheet needs a separate column with 2–100 categories");
			return;
		}
		if (rows.some((row) => row.message.length > 20000)) {
			setError("A message exceeds 20,000 characters");
			return;
		}
		setError("");
		setRunning(true);
		setComparisonInfo(mode === "compare" ? currentComparison : null);
		const next = createSnapshotPair();
		setSnapshots(createSnapshotPair());
		const controller = new AbortController();
		abortRef.current = controller;
		let timer: ReturnType<typeof setTimeout> | null = null;
		const publish = () =>
			setSnapshots({
				jev: copySnapshot(next.jev),
				comparison: copySnapshot(next.comparison),
			});
		const flush = () => {
			if (timer) return;
			timer = setTimeout(() => {
				publish();
				timer = null;
			}, 80);
		};
		const consume = (
			provider: Provider,
			event: Exclude<StreamEvent, { type: "done" }>,
		) => {
			const snapshot = next[provider];
			snapshot.processed += 1;
			if (event.type === "result") {
				snapshot.categorized += 1;
				if (event.costUsd !== undefined) {
					snapshot.costUsd += event.costUsd;
					snapshot.priced += 1;
				}
				snapshot.results[event.index] = event.category;
				snapshot.counts[event.category] =
					(snapshot.counts[event.category] ?? 0) + 1;
				const confidence = event.confidence;
				if (
					typeof confidence === "number" &&
					Number.isFinite(confidence) &&
					confidence >= 0 &&
					confidence <= 1
				) {
					const bucket =
						snapshot.confidenceBuckets[
							confidence < 0.5 ? 0 : confidence < 0.8 ? 1 : 2
						];
					bucket[event.category] = (bucket[event.category] ?? 0) + 1;
				}
				snapshot.animation += 1;
				snapshot.flights = [
					...snapshot.flights.slice(-11),
					{
						id: snapshot.animation,
						message: rows[event.index].message,
						category: event.category,
					},
				];
			} else {
				snapshot.failed += 1;
				snapshot.failureMessage ??= event.message;
			}
			flush();
		};
		async function runProvider(provider: Provider, url: string) {
			try {
				const response = await fetch(url, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						rows,
						categories,
						comparisonId:
							provider === "comparison" ? currentComparison?.id : undefined,
					}),
					signal: controller.signal,
				});
				for await (const event of readClassificationStream(response, {
					rowCount: rows.length,
					categories: new Set(categories),
				})) {
					consume(provider, event);
				}
			} catch (caught) {
				if (controller.signal.aborted) return;
				const message =
					caught instanceof Error ? caught.message : "Classification stopped";
				next[provider].failureMessage ??= message;
				const snapshot = next[provider];
				snapshot.failed += rows.length - snapshot.processed;
				snapshot.processed = rows.length;
				flush();
			}
		}
		try {
			await Promise.all(
				mode === "compare"
					? [
							runProvider("jev", "/api/classify"),
							runProvider("comparison", "/api/classify-comparison"),
						]
					: [runProvider("jev", "/api/classify")],
			);
		} finally {
			if (timer) clearTimeout(timer);
			publish();
			// Keep the stack mounted for flights created by the final stream events.
			await new Promise((resolve) => setTimeout(resolve, 650));
			setRunning(false);
			abortRef.current = null;
		}
	}

	function stop() {
		abortRef.current?.abort();
	}

	function selectMode(nextMode: DashboardMode) {
		if (abortRef.current || nextMode === mode) return;
		saveMode(nextMode);
		setMode(nextMode);
		setSnapshots(createSnapshotPair());
		setComparisonInfo(null);
		setError("");
	}

	function reset() {
		saveDashboard(null, createSnapshotPair(), null);
		setParsedWorkbook(null);
		setSession(null);
		setSnapshots(createSnapshotPair());
		setComparisonInfo(null);
		setError("");
	}

	return {
		fileName: session?.fileName ?? null,
		mode,
		categories,
		rows,
		availableRows,
		sampleSize,
		canChangeSampleSize: !running,
		needsReuploadForSampleSize: session !== null && parsedWorkbook === null,
		snapshots,
		running,
		error: error || statusError,
		configured,
		comparisonConfigured,
		comparisonInfo: comparisonInfo ?? currentComparison,
		comparisonError,
		chooseFile,
		changeSampleSize,
		run,
		stop,
		selectMode,
		reset,
	};
}
