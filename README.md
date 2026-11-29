<a href="https://github.com/murabcd/jevon">
  <img alt="Jevon dashboard showing message classification, category distribution, and Jev confidence." src="./preview/jevon.png">
  <h1 align="center">Jevon</h1>
</a>

<p align="center">
  A Visual AI Message Classification Dashboard Built With React and AI SDK.
</p>

<p align="center">
  <a href="#features"><strong>Features</strong></a> ·
  <a href="#model-providers"><strong>Model Providers</strong></a> ·
  <a href="#deploy-your-own"><strong>Deploy Your Own</strong></a> ·
  <a href="#running-locally"><strong>Running locally</strong></a>
</p>
<br/>

## Features

- [Vite](https://vite.dev)
  - Fast development and builds with [React](https://react.dev)
  - Local server API for classification and provider calls
- [AI SDK](https://ai-sdk.dev/docs)
  - Typed Jev decisions through the TypeSafe provider
  - Streamed classification results with confidence, latency, and estimated costs
  - Jev mode for standalone classification and an optional Compare mode with a configurable backend
- [Recharts](https://recharts.org)
  - Live category distributions, confidence charts, and provider agreement
  - Animated message cards and progress counters
- [Shadcn/ui](https://ui.shadcn.com)
  - Styling with [Tailwind CSS](https://tailwindcss.com)
  - Component primitives from [Radix UI](https://www.radix-ui.com) for accessibility
- Spreadsheet Import
  - Read Excel workbooks in the browser with automatic message and category column detection
  - Use spreadsheet category labels as the available classification choices
  - Configure sample size and select messages across different categories
- Data Handling
  - Provider credentials stay in the server API
  - Messages are sent to providers when a run starts; results are saved in browser storage
  - Spreadsheet labels are reference annotations, not independently verified ground truth

## Model Providers

Jevon runs with a [TypeSafe](https://typesafe.ai) API key for Jev classification through the [AI SDK](https://ai-sdk.dev/docs). **Jev mode works on its own.**

**Compare mode is optional.** Choose a backend in **Comparison settings** (the gear visible in Compare mode); the dashboard uses its name in charts and results. Both classifiers receive the same sampled messages and must return a category from the imported labels.

- Jev model (`jev-1.13.0`): Selects a category from the imported labels and reports confidence, latency, and estimated input-token cost
- OpenAI-compatible API (`openai-compatible`): Calls a configured chat completions model through AI SDK, including compatible hosted or local endpoints
- Custom classifier (`http`): Calls your classification endpoint with the message and allowed categories

Cost figures cover the current run. Jev cost is estimated from reported billable input tokens. Custom classifiers can report USD cost. OpenAI-compatible model pricing is not configured, so its cost appears as a dash. Ruble equivalents use the latest published USD/RUB rate from the Bank of Russia. A dash means cost is unavailable, not zero.

## Deploy Your Own

You can host your own version of Jevon with a TypeSafe API key. Add comparison credentials only if you enable Compare mode.

The server API currently runs through Vite in development and preview. Hosting the static UI bundle alone does not run classification; a production deployment needs a server runtime for the API. A one-click deployment is not configured yet.

## Running locally

You will need the environment variables [defined in `.env.example`](.env.example) to run Jevon. Store the TypeSafe API key in `.env.local`.

> Note: Do not commit your `.env.local` file, as it contains credentials for your provider accounts.

1. Install dependencies with `bun install`.
2. Create `.env.local` with `cp .env.example .env.local` and fill in `TYPESAFE_API_KEY`.

```bash
bun run dev
```

Your app should now be running on [localhost:5173](http://localhost:5173/).

To enable Compare mode, open **Comparison settings**, choose a backend, and enter its URL, optional display name, model ID when needed, and API key. Save to apply it to the next run. Select **Jev** in the **Jev / Compare** toggle to use Jev alone; your comparison settings remain saved. Configure settings by opening the app on its server through localhost.

UI settings are saved in the gitignored `.comparison-settings.local` file on the server with owner-only permissions. Keys are never returned to the browser. A blank key field keeps the existing key for the same backend and URL; changing the backend or URL requires entering any needed key again. Existing results retain the backend used for their run.

To compare a Dify app, enable its official [OpenAI Compatible Dify App plugin](https://github.com/langgenius/dify-official-plugins/tree/main/extensions/openai_compatible), then choose **OpenAI-compatible model** here. Set the API base URL to the plugin endpoint prefix (for example, `https://your-host/e/<endpoint-id>`, without `/chat/completions`) and use the key configured in the plugin. Enter a placeholder model ID such as `comparison`; the plugin ignores it. Configure the Dify app to return one of the imported category labels.

For `http`, Jevon sends a JSON POST body such as `{"message":"Where is my order?","categories":["Delivery","Payment"]}`. Return `{"category":"Delivery"}`, optionally including `confidence` between 0 and 1 and a nonnegative `costUsd`. Responses with unknown categories or invalid values count as errors.

Upload an Excel workbook containing message text and category labels on its first worksheet. Set **Sample size** using the settings icon beside **Jev / Compare**, choose a mode, and start the run. Changing the sample size clears previous results; after reloading the page, upload the workbook again.

For local JSON and Markdown comparison reports, run `bun scripts/compare.ts <workbook.xlsx> [sample-size]` against the running app. It uses the configured backend and writes reports to the gitignored `outputs` folder.
