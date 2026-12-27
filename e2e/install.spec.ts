import { test, expect } from '@playwright/test';
test('writing notes while the library installs harms neither', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.locator('.vn').first().click({ timeout: 60_000 }); // the first start sets up the whole database
  await page.getByRole('button', { name: 'Bibliothek laden' }).first().click();
  await page.getByRole('toolbar').getByLabel('Notiz').click();
  const text = page.getByLabel('Text', { exact: true });
  for (let i = 0; i < 12; i++) { await text.pressSequentially(`Zeile ${i} `); await page.waitForTimeout(250); }
  await expect(page.locator('.comm p').first()).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.locator('.comm p').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByLabel('Text', { exact: true }).or(page.locator('.md'))).toContainText('Zeile 11');
  await expect(page.getByText('SQLITE')).toHaveCount(0);
  expect(errors).toEqual([]);
});
