import { test, expect, type Browser, type Page } from '@playwright/test';
// The browser's private file system offers the same handles as a real folder. The test carries the files from one
// "device" to the other, as Nextcloud or Syncthing would.
const device = async (browser: Browser) => {
  const page = await (await browser.newContext({ locale: 'de-DE' })).newPage();
  await page.addInitScript(() => { (window as any).showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('shared', { create: true }); });
  await page.goto('/'); await page.locator('.vn').first().waitFor({ timeout: 60_000 }); return page;
};
const files = (p: Page) => p.evaluate(async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('shared', { create: true }), o: Record<string, string> = {}; for await (const [n, f] of (d as any).entries()) o[n] = await (await f.getFile()).text(); return o; });
const carry = async (from: Page, to: Page) => { const o = await files(from); await to.evaluate(async (o) => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('shared', { create: true }); for (const [n, t] of Object.entries(o)) { const w = await (await d.getFileHandle(n, { create: true })).createWritable(); await w.write(t); await w.close(); } }, o); };
const settings = (p: Page) => p.getByLabel('Einstellungen').first().click();
const now = async (p: Page) => { await p.getByRole('button', { name: 'Jetzt abgleichen' }).click(); await expect(p.getByText('Zuletzt abgeglichen')).toBeVisible(); await expect(p.getByRole('button', { name: 'Jetzt abgleichen' })).toBeEnabled(); };

test('highlights and notes reach a second device and come back changed', async ({ browser }) => {
  const [a, b] = await Promise.all([device(browser), device(browser)]);
  await a.locator('.vn', { hasText: /^3$/ }).click(); await a.getByLabel('Markieren gold').click(); await a.getByRole('toolbar').getByLabel('Notiz').click(); await a.getByLabel('Text', { exact: true }).fill('Vom ersten Gerät');
  await settings(a); await a.getByRole('button', { name: 'Ordner wählen' }).click(); await expect(a.getByText('Zuletzt abgeglichen')).toBeVisible();
  await settings(b); await b.getByRole('button', { name: 'Ordner wählen' }).click(); await expect(b.getByText('Zuletzt abgeglichen')).toBeVisible();
  await carry(a, b); await now(b); await b.keyboard.press('Escape');
  await expect(b.locator('.v[data-color="gold"]').first()).toContainText('Alle Dinge');
  await b.keyboard.press('8'); await b.getByText('Vom ersten Gerät').first().click(); await b.getByRole('button', { name: 'Bearbeiten' }).click(); await b.getByLabel('Text', { exact: true }).fill('Am zweiten Gerät ergänzt'); await b.waitForTimeout(500);
  await settings(b); await now(b); await carry(b, a); await now(a); await a.keyboard.press('Escape');
  await expect(a.getByLabel('Text', { exact: true })).toHaveValue('Am zweiten Gerät ergänzt'); // the note was open all along
  expect(Object.keys(await files(a))).toHaveLength(2);
  // Still connected after a restart
  await a.reload(); await a.locator('.vn').first().waitFor({ timeout: 60_000 }); await settings(a); await expect(a.getByText('Zuletzt abgeglichen')).toBeVisible();
});
