import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const manifest = JSON.parse(readFileSync('dist/data/manifest.json', 'utf8'));
test('an update that breaks off leaves the text in place, the next one works', async ({ page, context }) => {
  const files = () => page.evaluate(async () => (await (await (await caches.open('beroea-installed')).match('/core'))!.text()));
  await page.goto('/'); await page.locator('.vn').first().waitFor({ timeout: 60_000 }); const first = await files();
  await context.route('**/data/manifest.json', (r) => r.fulfill({ json: { ...manifest, core: { ...manifest.core, version: 'newer' } } }));
  let broken = 0; await context.route('**/data/core.1.bin', (r) => { broken++; return r.fulfill({ status: 503 }); });
  await page.reload(); await expect(page.locator('.vn').first()).toBeVisible({ timeout: 60_000 });
  expect(broken).toBeGreaterThan(0); expect(await files()).toBe(first);
  await context.unroute('**/data/core.1.bin');
  await page.reload(); await expect(page.locator('.vn').first()).toBeVisible({ timeout: 60_000 });
  expect(await files()).toBe('newer /core-b.db');
  await page.reload(); await expect(page.locator('.vn').first()).toBeVisible({ timeout: 60_000 }); expect(await files()).toBe('newer /core-b.db');
});
