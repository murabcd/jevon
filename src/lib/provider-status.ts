import { z } from "zod";

export const comparisonInfoSchema = z.object({
	id: z.string().min(1),
	name: z.string().min(1).max(80),
	costDescription: z.string(),
});

export type ComparisonInfo = z.infer<typeof comparisonInfoSchema>;

export const comparisonStatusSchema = z.discriminatedUnion("state", [
	z.object({ state: z.literal("disabled") }),
	z.object({ state: z.literal("invalid"), error: z.string() }),
	z.object({ state: z.literal("ready"), info: comparisonInfoSchema }),
]);

export const providerStatusSchema = z.object({
	configured: z.boolean(),
	model: z.string(),
	comparison: comparisonStatusSchema,
});

export type ComparisonStatus = z.infer<typeof comparisonStatusSchema>;
