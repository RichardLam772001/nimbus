import { defineConfig, devices } from "@playwright/test";

// Checks the GitHub Pages build (npm run build:pages) served the way Pages serves it.
export default defineConfig({
  testDir: ".",
  timeout: 60_000,
  use: { baseURL: "http://localhost:5318", ...devices["Desktop Chrome"] },
  webServer: {
    command: "npx vite preview --port 5318 --strictPort --base /nimbus/",
    cwd: "..",
    url: "http://localhost:5318/nimbus/",
    reuseExistingServer: false,
    env: { VITE_BASE: "/nimbus/" },
  },
});
