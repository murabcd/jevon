import useSWR from "swr";
import { providerStatusSchema } from "@/lib/provider-status";

async function fetchStatus(url: string) {
	const response = await fetch(url);
	if (!response.ok)
		throw new Error(`Status request failed: ${response.status}`);
	const data: unknown = await response.json();
	const parsed = providerStatusSchema.safeParse(data);
	if (!parsed.success) throw new Error("The status response is invalid");
	return parsed.data;
}

export function useProviderStatus() {
	const { data: status, error } = useSWR("/api/status", fetchStatus, {
		shouldRetryOnError: false,
	});
	const comparison = status?.comparison;
	return {
		configured: error ? null : (status?.configured ?? null),
		error: error ? "Could not load provider status. Reload to try again." : "",
		comparisonConfigured: error
			? false
			: status
				? comparison?.state === "ready"
				: null,
		comparisonInfo:
			!error && comparison?.state === "ready" ? comparison.info : null,
		comparisonError: comparison?.state === "invalid" ? comparison.error : "",
	};
}
