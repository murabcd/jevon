import path from "path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, loadEnv, type Plugin } from "vite"
import { handleApi } from "./server/api.ts"

function localApi(): Plugin {
  const middleware =
    (mode: string) =>
    (
      req: import("node:http").IncomingMessage,
      res: import("node:http").ServerResponse,
      next: () => void
    ) => {
      if (!req.url?.startsWith("/api/")) return next()
      const env = loadEnv(mode, process.cwd(), "")
      void handleApi(req, res, {
        typesafeKey: env.TYPESAFE_API_KEY,
        difyKey: env.DIFY_API_KEY,
        difyBaseUrl: env.DIFY_BASE_URL,
      }).catch((error) => {
        if (!res.headersSent) res.statusCode = 500
        if (!res.destroyed)
          res.end(
            JSON.stringify({
              error: error instanceof Error ? error.message : "API failed",
            })
          )
      })
    }
  return {
    name: "jevon-local-api",
    configureServer(server) {
      server.middlewares.use(middleware(server.config.mode))
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware(server.config.mode))
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), localApi()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
})
