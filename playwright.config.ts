import { defineConfig, devices } from '@playwright/test';

/** WebGL through SwiftShader, so screenshots are the same on every machine. */
const swiftshader = [
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist',
];
const CI = !!process.env.CI;

export default defineConfig({
  testDir: 'e2e',
  snapshotPathTemplate: '{testDir}/__screenshots__/{testFilePath}/{arg}{ext}',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  workers: CI ? 2 : undefined,
  // A stuck run ends with a report instead of running until the CI job is killed.
  globalTimeout: CI ? 30 * 60_000 : 0,
  reporter: CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: 'http://localhost:4173', trace: 'off' },
  expect: {
    // PRD: screenshots match the baseline within 0.5% of pixels.
    toHaveScreenshot: { maxDiffPixelRatio: 0.005, animations: 'disabled', caret: 'hide' },
  },
  webServer: {
    command: 'node scripts/serve.mjs 4173',
    url: 'http://localhost:4173/apps/demo/test/viewer.html',
    reuseExistingServer: !CI,
  },
  projects: [
    {
      name: 'visual',
      testMatch: /visual\/.*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], launchOptions: { args: swiftshader } },
    },
    {
      name: 'chromium',
      testIgnore: /visual\//,
      use: { ...devices['Desktop Chrome'], launchOptions: { args: swiftshader } },
    },
    // The load-time test throttles with the DevTools protocol, which only Chromium has.
    {
      name: 'firefox',
      testIgnore: [/visual\//, /perf\.spec/],
      use: {
        ...devices['Desktop Firefox'],
        // Headless Firefox has no WebGL on a Linux machine without a GPU. On CI it runs in a
        // window on a virtual display (xvfb-run), with WebGL allowed on the software renderer.
        headless: !CI,
        launchOptions: { firefoxUserPrefs: { 'webgl.force-enabled': true } },
      },
    },
    { name: 'webkit', testIgnore: [/visual\//, /perf\.spec/], use: devices['Desktop Safari'] },
  ],
});
