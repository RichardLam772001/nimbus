/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// These let the page use several CPU cores (SharedArrayBuffer), which makes the
// natural voice generate speech faster than it plays. GitHub Pages can't send
// headers, so the built site adds them with a service worker (public/coi-sw.js).
const isolation = { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" };

export default defineConfig({
  // GitHub Pages serves the app from /<repo>/; set VITE_BASE=/nimbus/ for that build.
  base: process.env.VITE_BASE ?? "/",
  plugins: [react()],
  // The natural-voice worker (Kokoro) is an ES module and loads its own chunks.
  worker: { format: "es" },
  // Pre-bundle it up front; otherwise the dev server finds it late and reloads the page.
  optimizeDeps: { include: ["kokoro-js"] },
  server: {
    port: 5317,
    strictPort: true,
    proxy: { "/api": "http://localhost:8417" },
    headers: isolation,
  },
  preview: { port: 5317, strictPort: true, headers: isolation },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["src/test-setup.ts"],
  },
});
