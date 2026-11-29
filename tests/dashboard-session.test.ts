import { afterEach, beforeEach, expect, test } from "bun:test";
import type { Snapshot } from "../src/lib/classification-snapshot";
import {
	type DashboardSession,
	loadDashboard,
	saveDashboard,
} from "../src/lib/dashboard-session";

const values = new Map<string, string>();
const storage = {
	getItem: (key: string) => values.get(key) ?? null,
	setItem: (key: string, value: string) => {
		values.set(key, value);
	},
	removeItem: (key: string) => {
		values.delete(key);
	},
};

beforeEach(() => {
	Object.defineProperty(globalThis, "localStorage", {
		configurable: true,
		value: storage,
	});
	values.clear();
});

afterEach(() => {
	Reflect.deleteProperty(globalThis, "localStorage");
});

const session: DashboardSession = {
	fileName: "messages.xlsx",
	rows: [{ sheetRow: 2, message: "Where is my order?", reference: "Delivery" }],
	availableRows: 21881,
	categories: ["Delivery", "Payment"],
};

const snapshot: Snapshot = {
	processed: 1,
	categorized: 1,
	failed: 0,
	costUsd: 0.002,
	priced: 1,
	counts: { Delivery: 1 },
	results: { 0: "Delivery" },
	confidenceBuckets: [{}, {}, { Delivery: 1 }],
	animation: 1,
	flights: [{ id: 1, message: "Where is my order?", category: "Delivery" }],
};

const comparisonInfo = {
	id: "test-classifier",
	name: "Test classifier",
	costDescription: "Reported USD cost.",
};

test("restores the sampled comparison and chart data without replaying flights", () => {
	saveDashboard(
		session,
		{ jev: snapshot, comparison: snapshot },
		comparisonInfo,
	);

	const restored = loadDashboard();
	expect(restored?.session).toEqual(session);
	expect(restored?.snapshots.jev.processed).toBe(1);
	expect(restored?.snapshots.comparison.costUsd).toBe(0.002);
	expect(restored?.comparisonInfo).toEqual(comparisonInfo);
	expect(restored?.snapshots.jev.confidenceBuckets[2].Delivery).toBe(1);
	expect(restored?.snapshots.jev.flights).toEqual([]);
});

test("clears the saved comparison when starting another", () => {
	saveDashboard(
		session,
		{ jev: snapshot, comparison: snapshot },
		comparisonInfo,
	);
	saveDashboard(null, { jev: snapshot, comparison: snapshot }, null);

	expect(loadDashboard()).toBeNull();
});

test("ignores malformed saved state", () => {
	storage.setItem("jevon:comparison:v2", '{"version":2,"session":{}}');

	expect(loadDashboard()).toBeNull();
});

test("rejects comparison results without their backend identity", () => {
	saveDashboard(session, { jev: snapshot, comparison: snapshot }, null);
	expect(loadDashboard()).toBeNull();
});
