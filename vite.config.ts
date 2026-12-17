/// <reference types="vitest/config" />
import { createReadStream, existsSync, readFileSync } from "node:fs";
import { join, normalize } from "node:path";
import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const root = fileURLToPath(new URL(".", import.meta.url));
/** The app's version; `pnpm release` checks it agrees with tauri.conf.json and Cargo.toml. */
const version = (JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string }).version;

/**
 * Browser preview only (`pnpm dev` outside Tauri): serves /mock/* from ./mock so the UI can run
 * on a real catalog and a sample profile. Never part of a build.
 */
function devMock(): Plugin {
  return {
    name: "reliquary-dev-mock",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/mock", (req, res, next) => {
        const rel = normalize(decodeURIComponent((req.url ?? "/").split("?")[0] ?? "/")).replace(/^([/\\])+/, "");
        const file = join(root, "mock", rel);
        if (!file.startsWith(join(root, "mock")) || !existsSync(file)) return next();
        res.setHeader("Content-Type", file.endsWith(".json") ? "application/json" : "application/octet-stream");
        createReadStream(file).pipe(res);
      });
    },
  };
}

// Tauri expects a fixed port and no screen clearing.
export default defineConfig({
  plugins: [react(), tailwindcss(), devMock()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  define: { __APP_VERSION__: JSON.stringify(version) },
  clearScreen: false,
  server: {
    port: 1430,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**", "**/target/**", "**/.cache/**", "**/design/**"] },
  },
  envPrefix: ["VITE_", "TAURI_ENV_"],
  build: {
    // Two pages: the app, and the splash every start opens with (docs/desktop.md, "Starting").
    rollupOptions: { input: { main: join(root, "index.html"), splash: join(root, "splash.html") } },
    target: "es2022",
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
  },
  test: {
    include: ["src/**/*.test.ts"],
  },
});
