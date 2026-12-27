import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'e2e', timeout: process.env.CI ? 120_000 : 30_000, expect: { timeout: 6000 }, workers: process.env.CI ? 2 : 3, fullyParallel: true, reporter: 'list',
  use: { actionTimeout: 6000, baseURL: 'http://localhost:1447', locale: 'de-DE', viewport: { width: 1440, height: 900 }, launchOptions: { executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium' } },
  webServer: { command: 'npx vite preview', url: 'http://localhost:1447', reuseExistingServer: true },
});
