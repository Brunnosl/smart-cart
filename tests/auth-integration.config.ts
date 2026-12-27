import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "auth-integration.spec.ts",
  timeout: 45_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: "line",
  outputDir: "../test-results/auth-integration",
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 5188 --strictPort",
    url: "http://127.0.0.1:5188",
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      VITE_SUPABASE_URL: "http://127.0.0.1:9",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local-test",
      SUPABASE_URL: "http://127.0.0.1:9",
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local-test",
    },
  },
  use: {
    baseURL: "http://127.0.0.1:5188",
    browserName: "chromium",
    channel: "chrome",
    locale: "pt-BR",
    serviceWorkers: "block",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
