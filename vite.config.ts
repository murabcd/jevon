import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";
import { handleApi } from "./server/api.ts";
import {
	ComparisonSettingsStore,
	handleComparisonSettings,
} from "./server/comparison-settings.ts";

function localApi(): Plugin {
	const settings = new ComparisonSettingsStore(
		path.resolve(process.cwd(), ".comparison-settings.local"),
	);
	const middleware =
		(mode: string) =>
		(req: IncomingMessage, res: ServerResponse, next: () => void) => {
			if (!req.url?.startsWith("/api/")) return next();
			const env = loadEnv(mode, process.cwd(), "");
			const handle = async () => {
				if (req.url === "/api/comparison-settings")
					return handleComparisonSettings(req, res, settings);
				return handleApi(req, res, {
					typesafeKey: env.TYPESAFE_API_KEY,
					comparison: await settings.resolve(),
				});
			};
			void handle().catch((error) => {
				if (!res.headersSent) res.statusCode = 500;
				if (!res.destroyed)
					res.end(
						JSON.stringify({
							error: error instanceof Error ? error.message : "API failed",
						}),
					);
			});
		};
	return {
		name: "jevon-local-api",
		configureServer(server) {
			server.middlewares.use(middleware(server.config.mode));
		},
		configurePreviewServer(server) {
			server.middlewares.use(middleware(server.config.mode));
		},
	};
}

// https://vite.dev/config/
export default defineConfig({
	plugins: [react(), tailwindcss(), localApi()],
	resolve: {
		alias: {
			"@": path.resolve(import.meta.dirname, "./src"),
		},
	},
});
