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
  - Jev mode for classification and Compare mode for side-by-side results against a Dify chat app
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
  - Messages are sent to providers when a run starts; results stay in browser memory
  - Spreadsheet labels are reference annotations, not independently verified ground truth

## Model Providers

Jevon uses [TypeSafe](https://typesafe.ai) for Jev classification through the [AI SDK](https://ai-sdk.dev/docs). Optional [Dify](https://dify.ai) integration runs the same sampled messages through your configured chat app for comparison.

- Jev model (`jev-1.13.0`): Selects a category from the imported labels and reports confidence, latency, and estimated input-token cost
- Dify chat app: Returns a category from the same label set, with latency and USD cost when reported by the app; each message starts a new conversation

Cost figures cover the current run. Jev cost is estimated from reported billable input tokens; Dify cost may omit retrieval, reranking, and tool charges. Ruble equivalents use the latest published USD/RUB rate from the Bank of Russia. Missing cost data appears as a dash.

## Deploy Your Own

You can host your own version of Jevon with a TypeSafe API key and optional Dify credentials.

The server API currently runs through Vite in development and preview. Hosting the static UI bundle alone does not run classification; a production deployment needs a server runtime for the API. A one-click deployment is not configured yet.

## Running locally

You will need the environment variables [defined in `.env.example`](.env.example) to run Jevon. Store provider credentials in `.env.local`.

> Note: Do not commit your `.env.local` file, as it contains credentials for your provider accounts.

1. Install dependencies with `bun install`.
2. Create `.env.local` with `cp .env.example .env.local` and fill in `TYPESAFE_API_KEY`.
3. For Compare mode, also set `DIFY_API_KEY` and `DIFY_BASE_URL`. Configure the Dify app to return one of the category labels in your spreadsheet.

```bash
bun run dev
```

Your app should now be running on [localhost:5173](http://localhost:5173/).

Upload an Excel workbook containing message text and category labels on its first worksheet. Set **Sample size** using the settings icon beside **Jev / Compare**, choose a mode, and start the run. Changing the sample size clears previous results; after reloading the page, upload the workbook again.
