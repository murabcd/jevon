import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { comparisonSample } from "../src/lib/comparison-sample";
import { providerStatusSchema } from "../src/lib/provider-status";
import { readClassificationStream } from "../src/lib/stream-events";
import { categoryLabels, parseWorkbook } from "../src/lib/workbook";

type Classification = {
	category?: string;
	confidence?: number;
	costUsd?: number;
	latencyMs?: number;
	error?: string;
};

const workbookPath = process.argv[2];
const sampleSize = Number(process.argv[3] ?? 24);
const baseUrl = process.env.JEV_BASE_URL ?? "http://127.0.0.1:5173";
if (!workbookPath) {
	throw new Error(
		"Usage: bun scripts/compare.ts <workbook.xlsx> [sample-size]",
	);
}
if (!Number.isInteger(sampleSize) || sampleSize < 1 || sampleSize > 100) {
	throw new Error("Sample size must be an integer from 1 to 100");
}

const statusResponse = await fetch(new URL("/api/status", baseUrl));
if (!statusResponse.ok) throw new Error("The local API is unavailable");
const rawStatus: unknown = await statusResponse.json();
const status = providerStatusSchema.parse(rawStatus);
if (!status.configured) throw new Error("The Jev API is not configured");
if (status.comparison.state !== "ready") {
	throw new Error(
		status.comparison.state === "invalid"
			? status.comparison.error
			: "Configure a comparison backend in the app first.",
	);
}
const comparison = status.comparison.info;
const workbook = await parseWorkbook(
	new File(
		[new Uint8Array(await readFile(workbookPath))],
		basename(workbookPath),
	),
);
const categories = categoryLabels(workbook, workbook.defaultCategoryColumn);
if (categories.length < 2) throw new Error("Workbook has too few categories");
const sample = comparisonSample(workbook, sampleSize);
if (sample.length !== sampleSize) throw new Error("Not enough eligible rows");

async function classify(route: string): Promise<Map<number, Classification>> {
	const response = await fetch(new URL(route, baseUrl), {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			categories,
			rows: sample,
			comparisonId: comparison.id,
		}),
		signal: AbortSignal.timeout(180_000),
	});
	const results = new Map<number, Classification>();
	for await (const event of readClassificationStream(response, {
		rowCount: sample.length,
		categories: new Set(categories),
	})) {
		if (event.type === "result") {
			const { index, type: _type, ...result } = event;
			results.set(index, result);
		} else results.set(event.index, { error: event.message });
	}
	return results;
}

const started = performance.now();
const [jevResults, comparisonResults] = await Promise.all([
	classify("/api/classify"),
	classify("/api/classify-comparison"),
]);
const rows = sample.map((row, index) => ({
	...row,
	jev: jevResults.get(index) ?? { error: "No result" },
	comparison: comparisonResults.get(index) ?? { error: "No result" },
}));
const summary = {
	sampleSize: rows.length,
	model: status.model,
	comparison,
	wallMs: Math.round(performance.now() - started),
	agreement: rows.filter(
		(row) => row.jev.category && row.jev.category === row.comparison.category,
	).length,
	jevReferenceMatches: rows.filter((row) => row.jev.category === row.reference)
		.length,
	comparisonReferenceMatches: rows.filter(
		(row) => row.comparison.category === row.reference,
	).length,
	jevErrors: rows.filter((row) => row.jev.error).length,
	comparisonErrors: rows.filter((row) => row.comparison.error).length,
};
const escapeCell = (value: unknown) =>
	String(value ?? "—")
		.replaceAll("|", "\\|")
		.replace(/\r?\n/g, " ");
const name = escapeCell(comparison.name);
const report = [
	`# Jev vs ${name}`,
	"",
	"Identical sampled messages were sent to both classifiers. Spreadsheet labels are reference annotations, not independently verified ground truth.",
	"",
	"| Metric | Count |",
	"| --- | ---: |",
	`| Agreement | ${summary.agreement} / ${rows.length} |`,
	`| Jev matches sheet label | ${summary.jevReferenceMatches} / ${rows.length} |`,
	`| ${name} matches sheet label | ${summary.comparisonReferenceMatches} / ${rows.length} |`,
	`| Jev errors | ${summary.jevErrors} |`,
	`| ${name} errors | ${summary.comparisonErrors} |`,
	"",
	`| Row | Reference | Jev | ${name} | Jev ms | ${name} ms |`,
	"| ---: | --- | --- | --- | ---: | ---: |",
	...rows.map(
		(row) =>
			`| ${[row.sheetRow, row.reference, row.jev.category ?? row.jev.error, row.comparison.category ?? row.comparison.error, row.jev.latencyMs, row.comparison.latencyMs].map(escapeCell).join(" | ")} |`,
	),
].join("\n");
const outputDirectory = resolve("outputs");
await mkdir(outputDirectory, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const prefix = resolve(outputDirectory, `comparison-${stamp}`);
await Promise.all([
	writeFile(
		`${prefix}.json`,
		JSON.stringify({ summary, comparisons: rows }, null, 2),
	),
	writeFile(`${prefix}.md`, `${report}\n`),
]);
console.log(
	JSON.stringify({ summary, report: `${prefix}.md`, data: `${prefix}.json` }),
);
