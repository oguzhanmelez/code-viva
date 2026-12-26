import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { getRequestListener } from "@hono/node-server";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { createLocalApp } from "./src/connector/server.ts";
import { openSettings, openUrl } from "./src/connector/settings.ts";
import { openLocalDatabase } from "./src/db/local.ts";

const PORT = 4601;
/** Vite reloads this file on restart; two databases on one folder would corrupt it. */
const shared = globalThis as { devDatabase?: ReturnType<typeof openLocalDatabase> };

/** Serves the local API from the dev server, so one command runs everything. */
function api(): Plugin {
  return {
    name: "api",
    apply: "serve",
    async configureServer(server) {
      // Away from the real settings and answers of whoever develops this.
      process.env.VIVA_HOME ??= resolve(".viva/dev-home");
      if (existsSync(".env")) process.loadEnvFile(".env");
      shared.devDatabase ??= openLocalDatabase(".viva/dev-db");
      const store = openSettings();
      const { app } = createLocalApp(await shared.devDatabase, store);
      const listener = getRequestListener(app.fetch);
      server.middlewares.use((request, response, next) =>
        /^\/api\/|[?&]anahtar=/.test(request.url ?? "") ? void listener(request, response) : next(),
      );
      const address = openUrl(`http://localhost:${PORT}`, store.settings);
      server.httpServer?.once("listening", () =>
        server.config.logger.info(`\n  Kod Sözlüsü: ${address}\n`),
      );
    },
  };
}

export default defineConfig({
  root: "web",
  plugins: [react(), api()],
  // Inlined fonts would be data: URLs, which the content security policy blocks.
  build: { outDir: "../dist", emptyOutDir: true, assetsInlineLimit: 0 },
  server: {
    host: "127.0.0.1",
    port: PORT,
    strictPort: true,
    // The dev home holds the key of the local page.
    fs: { allow: [".."], deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/.viva/**"] },
  },
});
