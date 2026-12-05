import { defineConfig, devices } from "@playwright/test";

// The e2e suite mocks /api in the browser, so only the Vite dev server is needed.
export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  use: { baseURL: "http://localhost:5317", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:5317",
    reuseExistingServer: !process.env.CI,
  },
});
