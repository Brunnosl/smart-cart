import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "planner-integration.spec.ts",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: "line",
  outputDir: "../test-results/planner-integration",
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 5187 --strictPort",
    url: "http://127.0.0.1:5187",
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      // Exercise development/StrictMode by default; opt into production React
      // separately to distinguish lifecycle regressions from production behavior.
      NODE_ENV: process.env.PLANNER_PRODUCTION_REACT_TEST === "1" ? "production" : "development",
      VITE_SUPABASE_URL: "http://127.0.0.1:9",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local-test",
      SUPABASE_URL: "http://127.0.0.1:9",
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local-test",
    },
  },
  use: {
    baseURL: "http://127.0.0.1:5187",
    browserName: "chromium",
    channel: "chrome",
    locale: "pt-BR",
    serviceWorkers: "block",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
