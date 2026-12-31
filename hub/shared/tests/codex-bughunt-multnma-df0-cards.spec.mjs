/**
 * codex-bughunt-multnma-df0-cards.spec.mjs: with zero residual df the cards showed phi = 1.000 and I2 = 0% while the
 * verdict below said phi is not estimable. The cards must say "not estimable" too; positive-df cards are unchanged.
 */
import { test, expect } from '@playwright/test';

test('df = 0: phi and I2 cards say not estimable, not a fallback number', async ({ page }) => {
  await page.goto('/multiplicative-nma/index.html');
  await page.locator('#data').fill('A, B, 0.5, 0.1');
  await page.locator('#btn-run').click();
  await expect(page.locator('#verdict')).toContainText('φ not estimable');
  const stats = page.locator('#stats');
  await expect(stats).toContainText('df');
  await expect(stats).toContainText('φ = not estimable');
  await expect(stats).toContainText('I² = not estimable');
  await expect(stats).not.toContainText('φ = 1.000');
  await expect(stats).not.toContainText('I² = 0%');
});

test('df > 0: phi and I2 cards still show numbers', async ({ page }) => {
  await page.goto('/multiplicative-nma/index.html');
  await page.locator('#btn-run').click();
  const t = await page.locator('#stats').innerText();
  expect(t).toMatch(/φ = \d+\.\d{3}/);
  expect(t).toMatch(/I² = \d+%/);
  expect(t).not.toContain('not estimable');
});
