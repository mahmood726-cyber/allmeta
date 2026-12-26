// p-curve: the note under p-uniform* said that the hybrid method for replications is not on the page, while its panel is
// directly below.
import { test, expect } from '@playwright/test';

test('the p-uniform* note points to the hybrid panel, which is below it and works', async ({ page }) => {
  await page.goto('/p-curve/index.html');
  await page.locator('#pst-run').click();
  const note = page.locator('p.hint', { hasText: 'The other estimators of puni_star' });
  await expect(note).toBeVisible();
  await expect(note).toContainText('(methods "P" and "LNP") are not on this page.');
  await expect(note).not.toContainText(/hybrid method[^.]*not on this page/);
  await expect(note).toContainText('The hybrid method for replications has its own panel below.');
  const a = await note.boundingBox(), b = await page.locator('#alm-hybrid').boundingBox();
  expect(b.y).toBeGreaterThan(a.y);
  await page.locator('#hyb-run').click();
  await expect(page.locator('#hyb-status')).toContainText('Hybrid method fitted to');
});
