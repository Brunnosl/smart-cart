import { defineConfig } from "@playwright/test";

const production = process.env.PRODUCTION_TEST === "1";
const mobileBundle = process.env.MOBILE_BUNDLE_TEST === "1";
const browserName = process.env.MOBILE_TEST_BROWSER === "webkit" ? "webkit" : "chromium";
const baseURL = process.env.MOBILE_TEST_URL || (mobileBundle ? "http://127.0.0.1:4174" : production ? "http://127.0.0.1:4173" : "http://127.0.0.1:5173");
if (!["127.0.0.1", "localhost"].includes(new URL(baseURL).hostname)) {
  throw new Error("Mobile tests require a loopback-only server.");
}

export default defineConfig({
  testDir: "./tests/mobile",
  outputDir: production ? "./test-results/mobile-production" : "./test-results/mobile",
  timeout: 45_000,
  // The development server compiles routes on the first visit.
  expect: { timeout: production ? 5_000 : 15_000 },
  workers: 1,
  webServer: process.env.MOBILE_TEST_URL ? undefined : {
    command: mobileBundle ? "npm run preview:mobile" : production ? "npm run preview" : "npm run dev -- --host 127.0.0.1 --port 5173 --strictPort",
    url: baseURL,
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
    baseURL,
    browserName,
    channel: browserName === "chromium" && !process.env.CI ? "chrome" : undefined,
    locale: "pt-BR",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
