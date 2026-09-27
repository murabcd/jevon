# Jevon

A local Vite dashboard for sorting spreadsheet messages with Jev through the AI SDK, with an optional comparison against a Dify chat app. The visual layout follows the linked transaction categorization demo: a stack of records, live donuts, and stacked bars.

## Run

```sh
bun install
cp .env.example .env.local
# Set TYPESAFE_API_KEY in .env.local; add DIFY_API_KEY and DIFY_BASE_URL for Compare mode
bun run dev
```

The app runs on the local Vite origin. Both API keys stay in the server API; they are never sent to the browser.

## Use

1. Upload the CDEK XLSX workbook used by the configured Dify app. The first worksheet is read in the browser.
2. The app detects the message and category columns. The CDEK example workbook uses B and D and has no header. The category list is extracted from the uploaded sheet; there are no built-in intent labels.
3. Open the settings icon beside **Jev / Compare** to set **Sample size**, the maximum number of messages to classify (24 by default, up to the workbook's 50,000-row limit). Changing it for a loaded workbook reselects rows and clears previous results. After a page reload, set the size and re-upload the workbook to apply it. Choose **Jev** to sort with Jev alone or **Compare** to send the same sample to Jev and Dify in parallel. The dashboard selects messages from different sheet categories. Compare mode shows separate donuts, agreement, and matches against spreadsheet labels; both modes show Jev confidence. The CDEK example sheet contains 21,881 message rows; the dashboard sends only the selected sample. The Dify app must return one of the category labels found in the workbook.

Dollar amounts beside Jev and Dify are totals for the current run. Jev is estimated from its reported billable input tokens at [TypeSafe's published rate of $0.042 per million input tokens](https://typesafe.ai/blog/introducing-system-one-models-and-jev); output tokens are free. Dify uses `metadata.usage.total_price` only when its chat response reports USD. Dify's amount may omit retrieval, reranking, and tool charges. The ruble amount uses the latest published USD/RUB rate from the [Bank of Russia's daily XML feed](https://www.cbr.ru/development/sxml/) and appears after a dot. A dash means the provider returned no usable USD cost. The cost tooltip notes when pricing covers only part of a run. Previous runs cannot be priced retroactively.

The existing category labels define the available choices, but they are not used as results. Spreadsheet labels are reference annotations, not independently verified ground truth. The actual messages stay in the browser until a run starts. Each Dify request begins a new conversation. Results live in browser memory and are not saved by the server. The project uses its existing theme provider with dark mode selected by default. The interface is English; source category names appear as written in the workbook.

## Compare with Dify

With the local app running, set the Dify app's API base URL and API key in your shell, then run:

```sh
DIFY_BASE_URL='https://your-dify-api.example/v1' \
DIFY_API_KEY='your-app-key' \
bun scripts/compare-dify.ts '/path/to/workbook.xlsx' 24
```

The comparison picks rows from different spreadsheet categories and sends identical message text to Jev and Dify concurrently. Every Dify request starts a separate conversation, so earlier messages cannot affect later classifications. It writes a Markdown report and JSON data under the gitignored `outputs/` directory. These files contain customer messages, so keep them local. Spreadsheet labels are reference annotations, not verified ground truth. Dify may retrieve examples from its knowledge base; this is an observed behavior comparison rather than a blind accuracy test.

Dify runs up to four requests at once. If Dify or a tool inside it reports a rate limit, pending Dify requests share a cooldown and retry with backoff. Jev keeps running independently. A persistent provider quota still surfaces as an error after the retry budget is exhausted.

## Checks

```sh
bun run build
bun run check
bun run typecheck
bun test
```

Biome handles linting and formatting. Run `bun run lint` for lint only,
`bun run format` to format files, or `bun run check:fix` to apply safe fixes.
The additional quality rules are documented in `tools/biome/README.md`.
