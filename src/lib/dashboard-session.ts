import { z } from "zod";
import type { Snapshot } from "@/lib/classification-snapshot";
import type { ComparisonRow } from "@/lib/comparison-sample";
import {
	type ComparisonInfo,
	comparisonInfoSchema,
} from "@/lib/provider-status";

const storageKey = "jevon:comparison:v2";
const modeStorageKey = "jevon:mode:v1";

export type DashboardMode = "jev" | "compare";

export function loadMode(hasSavedSession: boolean): DashboardMode {
	try {
		const mode = localStorage.getItem(modeStorageKey);
		if (mode === "jev" || mode === "compare") return mode;
	} catch {
		// Private browsing can prevent storage access.
	}
	return hasSavedSession ? "compare" : "jev";
}

export function saveMode(mode: DashboardMode): void {
	try {
		localStorage.setItem(modeStorageKey, mode);
	} catch {
		// Private browsing can prevent storage access.
	}
}

export type DashboardSession = {
	fileName: string;
	rows: ComparisonRow[];
	availableRows: number;
	categories: string[];
};

type SnapshotPair = { jev: Snapshot; comparison: Snapshot };

const countsSchema = z.record(z.string(), z.number().int().nonnegative());
const savedSnapshotSchema = z.object({
	processed: z.number().int().nonnegative(),
	categorized: z.number().int().nonnegative(),
	failed: z.number().int().nonnegative(),
	failureMessage: z.string().optional(),
	costUsd: z.number().finite().nonnegative(),
	priced: z.number().int().nonnegative(),
	counts: countsSchema,
	results: z.record(z.string(), z.string()),
	confidenceBuckets: z.tuple([countsSchema, countsSchema, countsSchema]),
});
const savedDashboardSchema = z.object({
	version: z.literal(2),
	comparisonInfo: comparisonInfoSchema.nullable(),
	session: z.object({
		fileName: z.string(),
		rows: z.array(
			z.object({
				sheetRow: z.number().int().positive(),
				message: z.string(),
				reference: z.string(),
			}),
		),
		availableRows: z.number().int().nonnegative(),
		categories: z.array(z.string()),
	}),
	snapshots: z.object({
		jev: savedSnapshotSchema,
		comparison: savedSnapshotSchema,
	}),
});

function savedSnapshot(snapshot: Snapshot) {
	const {
		processed,
		categorized,
		failed,
		failureMessage,
		costUsd,
		priced,
		counts,
		results,
		confidenceBuckets,
	} = snapshot;
	return {
		processed,
		categorized,
		failed,
		failureMessage,
		costUsd,
		priced,
		counts,
		results,
		confidenceBuckets,
	};
}

function restoreSnapshot(
	snapshot: z.infer<typeof savedSnapshotSchema>,
): Snapshot {
	return { ...snapshot, animation: 0, flights: [] };
}

export function loadDashboard(): {
	session: DashboardSession;
	snapshots: SnapshotPair;
	comparisonInfo: ComparisonInfo | null;
} | null {
	try {
		const value = localStorage.getItem(storageKey);
		if (!value) return null;
		const parsed = savedDashboardSchema.safeParse(JSON.parse(value));
		if (!parsed.success) return null;
		const { session, snapshots, comparisonInfo } = parsed.data;
		if (
			snapshots.jev.processed > session.rows.length ||
			snapshots.comparison.processed > session.rows.length ||
			(snapshots.comparison.processed > 0 && comparisonInfo === null)
		)
			return null;
		return {
			session,
			comparisonInfo,
			snapshots: {
				jev: restoreSnapshot(snapshots.jev),
				comparison: restoreSnapshot(snapshots.comparison),
			},
		};
	} catch {
		return null;
	}
}

export function saveDashboard(
	session: DashboardSession | null,
	snapshots: SnapshotPair,
	comparisonInfo: ComparisonInfo | null,
): void {
	try {
		if (!session) {
			localStorage.removeItem(storageKey);
			return;
		}
		localStorage.setItem(
			storageKey,
			JSON.stringify({
				version: 2,
				comparisonInfo,
				session,
				snapshots: {
					jev: savedSnapshot(snapshots.jev),
					comparison: savedSnapshot(snapshots.comparison),
				},
			}),
		);
	} catch {
		// Private browsing or storage quotas can prevent persistence.
	}
}
