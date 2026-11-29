import { Settings } from "lucide-react";
import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import {
	Field,
	FieldDescription,
	FieldGroup,
	FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	type ComparisonFields,
	type ComparisonSettingsResponse,
	comparisonProviderSchema,
	comparisonSettingsResponseSchema,
} from "@/lib/comparison-settings";

const settingsUrl = "/api/comparison-settings";

async function fetchSettings(url: string) {
	const response = await fetch(url);
	if (!response.ok)
		throw new Error("Could not load comparison settings. Try again.");
	const raw: unknown = await response.json();
	return comparisonSettingsResponseSchema.parse(raw);
}

type SavedSettings = NonNullable<ComparisonSettingsResponse["settings"]>;

function BackendForm({
	settings,
	onSaved,
}: {
	settings: SavedSettings | null;
	onSaved: () => Promise<void>;
}) {
	const [fields, setFields] = useState<ComparisonFields>(
		() =>
			settings ?? {
				provider: "openai-compatible",
				name: "",
				baseUrl: "",
				model: "",
			},
	);
	const [key, setKey] = useState<string | undefined>();
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const sameEndpoint =
		fields.provider === settings?.provider &&
		fields.baseUrl === settings?.baseUrl;
	const hasKey = sameEndpoint && settings?.hasApiKey;
	const isModel = fields.provider === "openai-compatible";
	function update(field: keyof ComparisonFields, value: string) {
		setFields((current) => ({ ...current, [field]: value }));
		setError("");
	}
	async function save(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setSaving(true);
		setError("");
		try {
			const response = await fetch(settingsUrl, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ ...fields, apiKey: key }),
			});
			if (!response.ok) {
				const body: unknown = await response.json().catch(() => null);
				throw new Error(
					typeof body === "object" &&
						body !== null &&
						"error" in body &&
						typeof body.error === "string"
						? body.error
						: "Could not save settings.",
				);
			}
			await onSaved();
		} catch (caught) {
			setError(
				caught instanceof Error ? caught.message : "Could not save settings.",
			);
		} finally {
			setSaving(false);
		}
	}
	return (
		<form onSubmit={save} className="flex flex-col gap-5">
			<fieldset disabled={saving} className="min-w-0">
				<FieldGroup className="gap-4">
					<Field>
						<FieldLabel htmlFor="comparison-provider">Backend</FieldLabel>
						<Select
							value={fields.provider}
							onValueChange={(value) => {
								const provider = comparisonProviderSchema.parse(value);
								setFields({ provider, name: "", baseUrl: "", model: "" });
								setKey(undefined);
								setError("");
							}}
						>
							<SelectTrigger id="comparison-provider" className="w-full">
								<SelectValue placeholder="Choose a backend" />
							</SelectTrigger>
							<SelectContent>
								<SelectGroup>
									<SelectItem value="openai-compatible">
										OpenAI-compatible model
									</SelectItem>
									<SelectItem value="http">Custom HTTP classifier</SelectItem>
								</SelectGroup>
							</SelectContent>
						</Select>
					</Field>
					<Field>
						<FieldLabel htmlFor="comparison-name">
							Display name{" "}
							<span className="text-muted-foreground font-normal">
								(optional)
							</span>
						</FieldLabel>
						<Input
							id="comparison-name"
							value={fields.name}
							maxLength={80}
							placeholder={
								isModel
									? "Uses the model name by default"
									: "Reference classifier"
							}
							onChange={(event) => update("name", event.target.value)}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor="comparison-url">
							{fields.provider === "http" ? "Endpoint URL" : "API base URL"}
						</FieldLabel>
						<Input
							id="comparison-url"
							type="url"
							required
							value={fields.baseUrl}
							placeholder={
								fields.provider === "http"
									? "http://localhost:8000/classify"
									: "https://api.example.com/v1"
							}
							onChange={(event) => update("baseUrl", event.target.value)}
						/>
						<FieldDescription className="text-xs">
							{fields.provider === "http"
								? "Receives a message and allowed categories; returns a category as JSON."
								: "Use the chat completions API base, including /v1 if required."}
						</FieldDescription>
					</Field>
					{isModel && (
						<Field>
							<FieldLabel htmlFor="comparison-model">Model ID</FieldLabel>
							<Input
								id="comparison-model"
								required
								value={fields.model}
								placeholder="Model identifier from your provider"
								onChange={(event) => update("model", event.target.value)}
							/>
						</Field>
					)}
					<Field>
						<FieldLabel htmlFor="comparison-key">
							API key{" "}
							{
								<span className="text-muted-foreground font-normal">
									(optional)
								</span>
							}
						</FieldLabel>
						<Input
							id="comparison-key"
							type="password"
							autoComplete="new-password"
							value={key ?? ""}
							placeholder={
								hasKey ? "Key saved — leave blank to keep" : "Enter an API key"
							}
							onChange={(event) => setKey(event.target.value || undefined)}
						/>
						<FieldDescription className="text-xs">
							Saved on this server. Keys are never returned to the browser.
						</FieldDescription>
						{hasKey && (
							<Button
								type="button"
								variant="link"
								size="sm"
								onClick={() => setKey(key === "" ? undefined : "")}
							>
								{key === "" ? "Keep saved key" : "Remove saved key"}
							</Button>
						)}
					</Field>
				</FieldGroup>
			</fieldset>
			{error && (
				<p className="text-destructive text-sm" role="alert">
					{error}
				</p>
			)}
			<div className="flex justify-end">
				<Button type="submit" disabled={saving}>
					{saving ? "Saving…" : "Save settings"}
				</Button>
			</div>
		</form>
	);
}

function SettingsBody({ onSaved }: { onSaved: () => Promise<void> }) {
	const { data, error } = useSWR(settingsUrl, fetchSettings, {
		revalidateOnMount: true,
		shouldRetryOnError: false,
	});
	if (error)
		return (
			<p role="alert" className="text-destructive text-sm">
				Could not load settings. Close and reopen to try again.
			</p>
		);
	if (!data)
		return (
			<p role="status" className="text-muted-foreground text-sm">
				Loading settings…
			</p>
		);
	if (!data.editable)
		return (
			<p className="text-muted-foreground text-sm">
				Open the app on its server using localhost to edit comparison settings.
			</p>
		);
	return <BackendForm settings={data.settings} onSaved={onSaved} />;
}

export function ComparisonSettings({ running }: { running: boolean }) {
	const [open, setOpen] = useState(false);
	const { mutate } = useSWRConfig();
	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<DialogTrigger asChild>
				<button
					type="button"
					className="sample-settings-trigger"
					disabled={running}
					aria-label="Comparison settings"
					title="Comparison settings"
				>
					<Settings aria-hidden="true" />
				</button>
			</DialogTrigger>
			<DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
				<DialogHeader>
					<DialogTitle>Comparison settings</DialogTitle>
					<DialogDescription className="text-xs">
						Choose what to compare with Jev. Changes apply to your next run.
					</DialogDescription>
				</DialogHeader>
				{open && (
					<SettingsBody
						onSaved={async () => {
							await Promise.all([mutate("/api/status"), mutate(settingsUrl)]);
							setOpen(false);
						}}
					/>
				)}
			</DialogContent>
		</Dialog>
	);
}
