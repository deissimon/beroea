import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'e2e', timeout: 60_000, workers: 3, fullyParallel: true, reporter: 'list',
  use: { baseURL: 'http://localhost:1447', locale: 'de-DE', viewport: { width: 1440, height: 900 }, launchOptions: { executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium' } },
  webServer: { command: 'npx vite preview', url: 'http://localhost:1447', reuseExistingServer: true },
});
