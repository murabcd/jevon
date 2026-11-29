export type Snapshot = {
	processed: number;
	categorized: number;
	failed: number;
	failureMessage?: string;
	costUsd: number;
	priced: number;
	counts: Record<string, number>;
	results: Record<number, string>;
	confidenceBuckets: Record<string, number>[];
	animation: number;
	flights: { id: number; message: string; category: string }[];
};
export const createSnapshot = (): Snapshot => ({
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
export const createSnapshotPair = () => ({
	jev: createSnapshot(),
	comparison: createSnapshot(),
});

export function copySnapshot(snapshot: Snapshot): Snapshot {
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
