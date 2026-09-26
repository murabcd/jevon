# Jevon

A local Vite dashboard for categorizing spreadsheet rows with Jev through the AI SDK. The visual layout follows the linked transaction categorization demo: a stack of records, a live donut, and stacked bars.

## Run

```sh
bun install
cp .env.example .env.local
# Set TYPESAFE_API_KEY in .env.local
bun run dev
```

The app runs on the local Vite origin. The key stays in the server API; it is never sent to the browser.

## Use

1. Upload an XLSX or XLS file. The first worksheet is read in the browser.
    For a quick test, use `samples/sample-messages.xlsx` (12 synthetic messages).
2. The app detects the message and category columns. The CDEK example workbook uses B and D and has no header. The category list is extracted from the uploaded sheet; there are no built-in intent labels.
3. Start classification. The app sends each nonempty message and the selected category list to Jev, streaming results into the charts. The example sheet contains 21,881 rows, so a full run makes one Jev evaluation per row and can take time.

The existing category labels define the available choices, but they are not used as Jev results. The actual messages stay in the browser until a run starts. Results live in browser memory and are not saved by the server. The project uses its existing theme provider with dark mode selected by default. The interface is English; source category names appear as written in the workbook.

## Checks

```sh
bun run build
bun run lint
bun run typecheck
bun test
```
