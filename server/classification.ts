import { z } from "zod";

export const classificationSchema = z.object({
	category: z.string().trim().min(1),
	confidence: z.number().finite().min(0).max(1).optional(),
	costUsd: z.number().finite().nonnegative().optional(),
});

export type Classification = z.infer<typeof classificationSchema>;

export function extractCategory(
	answer: string,
	allowed: ReadonlySet<string>,
): string | undefined {
	const cleaned = answer.trim().replace(/^```(?:json)?\s*|\s*```$/gi, "");
	if (allowed.has(cleaned)) return cleaned;
	try {
		const value: unknown = JSON.parse(cleaned);
		if (typeof value !== "object" || value === null || Array.isArray(value)) {
			return undefined;
		}
		const matches = Object.values(value).filter(
			(item): item is string =>
				typeof item === "string" && allowed.has(item.trim()),
		);
		return matches.length === 1 ? matches[0].trim() : undefined;
	} catch {
		return undefined;
	}
}
