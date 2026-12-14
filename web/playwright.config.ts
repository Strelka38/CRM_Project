import { defineConfig } from "@playwright/test";
import { readSmokeTarget } from "./e2e/target";

const target = readSmokeTarget();

export default defineConfig({
  testDir: "e2e",
  testMatch: "smoke.spec.ts",
  outputDir: "e2e/.output",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 45_000,
  expect: { timeout: 20_000 },
  reporter: "line",
  use: {
    baseURL: target.baseURL,
    locale: "ru-RU",
    serviceWorkers: "block",
    ignoreHTTPSErrors: true,
    trace: "off",
    video: "off",
    screenshot: "only-on-failure",
    actionTimeout: 10_000,
    navigationTimeout: 30_000,
  },
  projects: [
    {
      name: "guest",
      grep: /@guest/,
      use: { viewport: { width: 1280, height: 800 }, isMobile: false },
    },
    {
      name: "desktop",
      grep: /@desktop/,
      use: { viewport: { width: 1280, height: 800 }, isMobile: false },
    },
    {
      name: "mobile",
      grep: /@mobile/,
      use: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
      },
    },
  ],
});
