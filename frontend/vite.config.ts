/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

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
  },
  preview: { port: 5317, strictPort: true },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["src/test-setup.ts"],
  },
});
