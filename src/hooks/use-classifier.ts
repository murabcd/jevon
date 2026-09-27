import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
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
import { parseStreamEvent, type StreamEvent } from "@/lib/stream-events";
import {
	categoryLabels,
	type ParsedWorkbook,
	parseWorkbook,
	sourceRows,
} from "@/lib/workbook";

type Provider = "jev" | "dify";
export type Snapshot = {
	processed: number;
	categorized: number;
	failed: number;
	costUsd: number;
	priced: number;
	counts: Record<string, number>;
	results: Record<number, string>;
	confidenceBuckets: Record<string, number>[];
	animation: number;
	flights: { id: number; message: string; category: string }[];
};
const blank = (): Snapshot => ({
	processed: 0,
	categorized: 0,
	failed: 0,
	costUsd: 0,
	priced: 0,
	counts: {},
	results: {},
	confidenceBuckets: [{}, {}, {}],
	animation: 0,
	flights: [],
});
const blankPair = () => ({ jev: blank(), dify: blank() });

async function fetchStatus(
	url: string,
): Promise<{ configured: boolean; difyConfigured: boolean }> {
	const response = await fetch(url);
	if (!response.ok)
		throw new Error(`Status request failed: ${response.status}`);
	const data: unknown = await response.json();
	if (
		typeof data !== "object" ||
		data === null ||
		!("configured" in data) ||
		typeof data.configured !== "boolean" ||
		!("difyConfigured" in data) ||
		typeof data.difyConfigured !== "boolean"
	) {
		throw new Error("The status response is invalid");
	}
	return {
		configured: data.configured,
		difyConfigured: data.difyConfigured,
	};
}

function copySnapshot(snapshot: Snapshot): Snapshot {
	return {
		...snapshot,
		counts: { ...snapshot.counts },
		results: { ...snapshot.results },
		confidenceBuckets: snapshot.confidenceBuckets.map((bucket) => ({
			...bucket,
		})),
		flights: [...snapshot.flights],
	};
}

export function useClassifier() {
	const [restored] = useState(loadDashboard);
	const [session, setSession] = useState<DashboardSession | null>(
		restored?.session ?? null,
	);
	const [snapshots, setSnapshots] = useState(restored?.snapshots ?? blankPair);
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
	const { data: status, error: statusError } = useSWR(
		"/api/status",
		fetchStatus,
		{ shouldRetryOnError: false },
	);
	const configured = statusError ? false : (status?.configured ?? null);
	const difyConfigured = statusError ? false : (status?.difyConfigured ?? null);
	const rows = session?.rows ?? [];
	const availableRows = session?.availableRows ?? 0;
	const categories = session?.categories ?? [];
	const abortRef = useRef<AbortController | null>(null);

	useEffect(() => {
		saveDashboard(session, snapshots);
	}, [session, snapshots]);

	async function chooseFile(file?: File): Promise<boolean> {
		if (!file) return false;
		setError("");
		setSession(null);
		setSnapshots(blankPair());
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
			setSnapshots(blankPair());
			setError("");
		}
	}

	async function run() {
		if (!rows.length || abortRef.current) return;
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
		const next = blankPair();
		const seen: Record<Provider, Set<number>> = {
			jev: new Set(),
			dify: new Set(),
		};
		setSnapshots(blankPair());
		const controller = new AbortController();
		abortRef.current = controller;
		let timer: ReturnType<typeof setTimeout> | null = null;
		const publish = () =>
			setSnapshots({
				jev: copySnapshot(next.jev),
				dify: copySnapshot(next.dify),
			});
		const flush = () => {
			if (timer) return;
			timer = setTimeout(() => {
				publish();
				timer = null;
			}, 80);
		};
		const consume = (provider: Provider, event: StreamEvent) => {
			if (
				event.type === "done" ||
				event.index < 0 ||
				event.index >= rows.length ||
				seen[provider].has(event.index)
			) {
				return;
			}
			seen[provider].add(event.index);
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
			}
			flush();
		};
		async function runProvider(provider: Provider, url: string) {
			try {
				let receivedDone = false;
				const response = await fetch(url, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ rows, categories }),
					signal: controller.signal,
				});
				if (!response.ok) {
					const body: unknown = await response.json().catch(() => null);
					const message =
						typeof body === "object" &&
						body !== null &&
						"error" in body &&
						typeof body.error === "string"
							? body.error
							: `API returned ${response.status}`;
					throw new Error(message);
				}
				if (!response.body)
					throw new Error("The API did not return a result stream");
				const reader = response.body.getReader();
				const decoder = new TextDecoder();
				let buffer = "";
				while (true) {
					const { value, done } = await reader.read();
					if (done) break;
					buffer += decoder.decode(value, { stream: true });
					const lines = buffer.split("\n");
					buffer = lines.pop() ?? "";
					for (const line of lines) {
						if (!line) continue;
						const event = parseStreamEvent(line);
						if (event.type === "done") receivedDone = true;
						consume(provider, event);
					}
				}
				if (buffer.trim()) {
					const event = parseStreamEvent(buffer);
					if (event.type === "done") receivedDone = true;
					consume(provider, event);
				}
				if (!receivedDone || seen[provider].size !== rows.length) {
					throw new Error("The result stream ended before all rows finished");
				}
			} catch (caught) {
				if (controller.signal.aborted) return;
				const message =
					caught instanceof Error ? caught.message : "Classification stopped";
				setError((current) =>
					[current, `${provider === "jev" ? "Jev" : "Dify"}: ${message}`]
						.filter(Boolean)
						.join(" · "),
				);
				for (let index = 0; index < rows.length; index++) {
					if (seen[provider].has(index)) continue;
					seen[provider].add(index);
					next[provider].processed += 1;
					next[provider].failed += 1;
				}
				flush();
			}
		}
		try {
			await Promise.all(
				mode === "compare"
					? [
							runProvider("jev", "/api/classify"),
							runProvider("dify", "/api/classify-dify"),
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
		setSnapshots(blankPair());
		setError("");
	}

	function reset() {
		saveDashboard(null, blankPair());
		setParsedWorkbook(null);
		setSession(null);
		setSnapshots(blankPair());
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
		error,
		configured,
		difyConfigured,
		chooseFile,
		changeSampleSize,
		run,
		stop,
		selectMode,
		reset,
	};
}
