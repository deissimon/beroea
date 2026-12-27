import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
const errors: string[] = [], START = 60_000; // the first start sets up the whole database
test.beforeEach(async ({ page }) => { errors.length = 0; page.on('pageerror', (e) => errors.push(e.message)); await page.goto('/'); await page.locator('.vn').first().waitFor({ timeout: START }); });
test.afterEach(() => expect(errors).toEqual([]));
const omni = async (page: Page, text: string) => { await page.keyboard.press('/'); await page.keyboard.type(text); await expect(page.getByRole('option').first()).toBeVisible(); };

test('a reference in the omnibox opens the passage and selects the verse', async ({ page }) => {
  await omni(page, 'röm 8,28'); await page.keyboard.press('Enter');
  await expect(page.locator('.where')).toHaveText('Römer 8');
  await expect(page.locator('.v.picked')).toContainText('denen, die Gott lieben');
  await expect(page.locator('.v.picked')).toBeInViewport();
});
test('a click on a translated word opens the original word', async ({ page }) => {
  await page.locator('.v .w', { hasText: 'Gnade' }).first().click();
  await expect(page.locator('.lemma')).toHaveText('χάρις');
  await expect(page.locator('.gloss')).toHaveText('Gnade');
  await page.locator('.rend button', { hasText: 'Dank' }).first().click();
  await expect(page.getByRole('region', { name: 'Wort', exact: true }).locator('li .hit').first()).toHaveText(/dank/i);
});
test('the thread joins the same word across translations', async ({ page }) => {
  await page.getByRole('button', { name: 'LUT', exact: true }).click();
  await page.getByText('King James Version').click(); await page.getByText('Greek New Testament').click(); await page.keyboard.press('Escape');
  await expect(page.locator('.heads b')).toHaveText(['LUT', 'KJV', 'GNT']);
  await page.locator('[data-n="43001001"] .w', { hasText: 'Wort' }).first().hover();
  const lit = await page.locator('.thr').allTextContents();
  expect(lit).toContain('Wort'); expect(lit).toContain('Word'); expect(lit).toContain('λόγος,');
});
test('Hebrew runs right to left with glosses from Luther', async ({ page }) => {
  await omni(page, '1. Mose 1'); await page.keyboard.press('Enter');
  await page.getByLabel('Mit Urtext Wort für Wort').click();
  const first = page.locator('.inter').first(); await expect(first).toHaveAttribute('dir', 'rtl');
  await expect(first.locator('.iw').first()).toContainText('Anfang');
  const [a, b] = [await first.locator('.iw').nth(0).boundingBox(), await first.locator('.iw').nth(1).boundingBox()]; expect(a!.x).toBeGreaterThan(b!.x);
});
test('highlight, note and copy survive a reload', async ({ page }) => {
  await page.locator('.vn', { hasText: /^3$/ }).click();
  await page.getByLabel('Markieren gold').click(); await expect(page.locator('.v[data-color="gold"]').first()).toContainText('Alle Dinge');
  await page.getByRole('toolbar').getByLabel('Notiz').click();
  await page.getByLabel('Text', { exact: true }).fill('Siehe Kol 1,16 **wichtig**'); await page.waitForTimeout(800); await page.reload();
  await expect(page.locator('.v[data-color="gold"]').first()).toBeVisible();
  await expect(page.locator('.md a[data-r]')).toHaveText('Kol 1,16'); await expect(page.locator('.md b')).toHaveText('wichtig');
});
test('search narrows by book and explains an empty result', async ({ page }) => {
  await page.keyboard.press('4'); const f = page.getByLabel('Suchbegriff'); await f.fill('"das wort des herrn"'); await f.press('Enter');
  await expect(page.locator('.sum b')).not.toHaveText('0'); const all = await page.locator('.sum b').textContent();
  await page.getByRole('button', { name: /^Jeremia: / }).click(); await expect(page.locator('.sum b')).not.toHaveText(all!);
  await f.fill('xyzabc'); await f.press('Enter'); await expect(page.getByText('Nichts gefunden')).toBeVisible();
});
test('people, map and back', async ({ page }) => {
  await omni(page, 'Paulus'); await page.getByRole('option', { name: /Paulus.*Person/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Paulus' })).toBeVisible();
  await page.keyboard.press('6'); await page.getByLabel('Ort finden', { exact: true }).fill('Ephe'); await page.locator('.res button').first().click();
  await expect(page.locator('.card')).toContainText('Ephesus');
  // The map stays movable after a place was chosen
  const label = page.locator('.map button', { hasText: 'Ephesus' }).first(), before = (await label.boundingBox())!;
  await page.locator('.map').focus(); await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await label.boundingBox())!.x).toBeLessThan(before.x - 30);
});
test('English interface', async ({ page }) => {
  await page.getByLabel('Einstellungen').click(); await page.getByRole('button', { name: 'English' }).click(); await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeVisible(); await expect(page.locator('.where')).toHaveText('John 1');
});
for (const theme of ['light', 'dark'] as const) test(`accessible in ${theme}`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: theme }); await page.locator('.v .w').first().click(); await expect(page.locator('.lemma')).toBeVisible();
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target).join(' | ')} ${v.nodes[0].failureSummary?.split('\n')[1] ?? ''}`)).toEqual([]);
});
test('phone layout', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 }); await expect(page.locator('.pane')).toHaveCount(1);
  expect((await page.locator('.pane .bar').boundingBox())!.height, 'the header fits in one row').toBeLessThan(56);
  await page.locator('.v .w', { hasText: 'Wort' }).first().click(); await expect(page.locator('.lemma')).toHaveText('λόγος');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
test('starts again without a network', async ({ page, context }) => {
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await context.setOffline(true); await page.reload();
  await expect(page.locator('.where')).toHaveText('Johannes 1', { timeout: START }); await expect(page.locator('.v').first()).toContainText('Im Anfang');
});
test('the interlinear stays German where Luther has no word of his own', async ({ page }) => {
  await omni(page, '1. Mose 1'); await page.keyboard.press('Enter'); await page.getByLabel('Mit Urtext Wort für Wort').click();
  await expect(page.locator('.inter').first().locator('.gl.en').first()).toHaveText('(Akkusativ)');
  await expect(page.locator('.inter').first()).not.toContainText('<obj.>');
});
test('a Greek word leads to the Septuagint', async ({ page }) => {
  await page.locator('.v .w', { hasText: 'Gnade' }).first().click(); await expect(page.locator('.lemma')).toHaveText('χάρις');
  await page.getByText('Im griechischen Alten Testament').click(); await page.getByRole('button', { name: 'Alle in der Suche öffnen' }).click();
  await expect(page.getByLabel('Übersetzung', { exact: true })).toHaveValue('22'); await expect(page.locator('.sum b')).not.toHaveText('0');
});
test('a New Testament alone says so in the Old Testament', async ({ page }) => {
  await page.getByRole('button', { name: 'LUT', exact: true }).click(); await page.getByText('Albrecht, Neues Testament').click(); await page.getByText('Luther 1912').click(); await page.keyboard.press('Escape');
  await expect(page.locator('.heads b, .trs')).toHaveText(['ALB']); await omni(page, '1. Mose 1'); await page.keyboard.press('Enter');
  await expect(page.getByText('Albrecht, Neues Testament enthält dieses Buch nicht')).toBeVisible();
});
test('note stars stand where the note belongs', async ({ page }) => {
  await page.getByRole('button', { name: 'LUT', exact: true }).click(); await page.getByText('Albrecht, Neues Testament').click(); await page.keyboard.press('Escape'); await omni(page, 'Mt 5'); await page.keyboard.press('Enter');
  await expect(page.locator('[data-n="40005001"]')).toContainText('auf die Bergeshöhe.* Dort setzte er sich nieder,* und'); await expect(page.locator('[data-n="40005003"]')).toContainText('"Selig sind* die Armen im Geist!* Denn');
  await page.getByRole('button', { name: 'LUT + ALB' }).click(); await page.getByText('Luther 1912').click(); await page.keyboard.press('Escape');
  await expect(page.locator('.flow')).toContainText('auf die Bergeshöhe.* Dort setzte');
});
test('a note opens on a tap and leads on', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 }); await page.getByRole('button', { name: 'LUT', exact: true }).click(); await page.getByText('Albrecht, Neues Testament').click(); await page.getByText('Luther 1912').click(); await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Anmerkung' }).first().click(); const note = page.getByRole('dialog', { name: 'Anmerkung' });
  await expect(note).toContainText('Denn es ist vorzeitig und ewig'); await page.keyboard.press('Escape'); await expect(note).toBeHidden();
  await page.getByRole('button', { name: 'Anmerkung' }).first().click(); await note.locator('a[data-r]').first().click(); await expect(page.locator('.where')).toHaveText('Johannes 8'); await expect(note).toBeHidden();
});
