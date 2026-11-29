import { afterEach, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import App from "../src/App";
import { TooltipProvider } from "../src/components/ui/tooltip";
import type { Snapshot } from "../src/lib/classification-snapshot";
import {
	loadDashboard,
	saveDashboard,
	saveMode,
} from "../src/lib/dashboard-session";

afterEach(() => Reflect.deleteProperty(globalThis, "localStorage"));

test.each([1, 0])(
	"a failed comparison remains visible after reload, including transport failures with %s failed rows",
	(failed) => {
		const values = new Map<string, string>();
		Object.defineProperty(globalThis, "localStorage", {
			configurable: true,
			value: {
				getItem: (key: string) => values.get(key) ?? null,
				setItem: (key: string, value: string) => values.set(key, value),
				removeItem: (key: string) => values.delete(key),
			},
		});
		const snapshot: Snapshot = {
			processed: 1,
			categorized: 1,
			failed: 0,
			costUsd: 0,
			priced: 0,
			counts: { Delivery: 1 },
			results: { 0: "Delivery" },
			confidenceBuckets: [{}, {}, {}],
			animation: 0,
			flights: [],
		};
		const reason = failed
			? "This model is currently experiencing high demand."
			: "The result stream ended before all rows finished";
		saveDashboard(
			{
				fileName: "messages.xlsx",
				rows: [
					{ sheetRow: 2, message: "Where is my order?", reference: "Delivery" },
				],
				availableRows: 1,
				categories: ["Delivery", "Payment"],
			},
			{
				jev: snapshot,
				comparison: {
					...snapshot,
					categorized: 1 - failed,
					failed,
					counts: failed ? {} : snapshot.counts,
					results: failed ? {} : snapshot.results,
					failureMessage: reason,
				},
			},
			{
				id: "reference",
				name: "Reference model",
				costDescription: "Unavailable",
			},
		);
		const html = renderToStaticMarkup(
			createElement(TooltipProvider, null, createElement(App)),
		);
		expect(html).toContain('role="alert"');
		const paperColumn = html
			.split('aria-label="Classification summary"')[1]
			?.split("</section>")[0];
		const modelChart = html
			.split('aria-label="Reference model classification"')[1]
			?.split("</section>")[0];
		const jevChart = html
			.split('aria-label="Jev classification"')[1]
			?.split("</section>")[0];
		expect(paperColumn).not.toContain('role="alert"');
		expect(modelChart).toContain('role="alert"');
		expect(jevChart).not.toContain('role="alert"');
		expect(modelChart).toContain(
			failed
				? "1 failed · Model busy. Try again later."
				: "Run incomplete · Request failed. Try again.",
		);
		expect(html).toContain(
			failed ? "Reference model: 1 failed" : "Reference model: Run incomplete",
		);
		expect(html).toContain(reason);
		expect(html).toContain("Comparison incomplete");
		expect(html).not.toContain("messages compared");
		expect(loadDashboard()?.snapshots.comparison.failureMessage).toBe(reason);
		expect(html).toContain('aria-label="Comparison settings"');
		saveMode("jev");
		const jevOnly = renderToStaticMarkup(
			createElement(TooltipProvider, null, createElement(App)),
		);
		expect(jevOnly).not.toContain('aria-label="Comparison settings"');
	},
);
