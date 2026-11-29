import { z } from "zod";

export const comparisonProviderSchema = z.enum(["openai-compatible", "http"]);
export const comparisonFieldsSchema = z.object({
	provider: comparisonProviderSchema,
	name: z.string().trim().max(80),
	baseUrl: z.string().trim().max(2048),
	model: z.string().trim().max(200),
});
export const comparisonUpdateSchema = comparisonFieldsSchema.extend({
	apiKey: z.string().trim().max(4096).optional(),
});
export const comparisonSettingsResponseSchema = z.object({
	editable: z.boolean(),
	settings: comparisonFieldsSchema
		.extend({ hasApiKey: z.boolean() })
		.nullable(),
});
export type ComparisonFields = z.infer<typeof comparisonFieldsSchema>;
export type ComparisonUpdate = z.infer<typeof comparisonUpdateSchema>;
export type ComparisonSettingsResponse = z.infer<
	typeof comparisonSettingsResponseSchema
>;
