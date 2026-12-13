import { defineConfig, devices } from '@playwright/test';

/* Every test runs in all three engines the library supports (XC-10): Chromium
   for Chrome and Edge, Firefox, and WebKit for Safari. Run one engine locally
   with --project=chromium (or firefox, webkit). */
export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  /* In CI: a stray test.only fails the run instead of passing with one test,
     a failed test is retried once with a trace recorded, and an HTML report
     is written so a failure on a runner can be opened and read (ci.yml
     uploads both). Locally nothing is retried, so a flaky test stays visible. */
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: 'http://localhost:4517',
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  /* The repository itself, and the published site as build/stage.mjs writes
     it (tests/static-site.spec.mjs), staged afresh for every run. */
  webServer: [
    {
      command: 'npx serve -l 4517 .',
      url: 'http://localhost:4517',
      reuseExistingServer: !process.env.CI,
      timeout: 30000,
    },
    {
      command: 'node build/stage.mjs && npx serve -l 4518 -c ../build/out/serve-site.json _site',
      url: 'http://localhost:4518',
      reuseExistingServer: false,
      timeout: 60000,
    },
  ],
});
