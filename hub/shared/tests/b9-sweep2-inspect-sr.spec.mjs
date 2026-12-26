// B9 browser sweep 2 (25 Dec 2026): inspect-sr "R script downloaded" line must not outlive the table it was made for.
import { test, expect } from '@playwright/test';

test('inspect-sr: the download status is cleared when the re-pool table changes or is reset', async ({ page }) => {
  page.on('dialog', d => d.accept());
  await page.goto('/inspect-sr/index.html');
  await page.locator('#eff-est').fill('0.5');
  await page.locator('#eff-se').fill('0.2');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#rcheck-dl').click()]);
  expect(dl.suggestedFilename()).toBe('inspect-sr-r-check.R');
  await expect(page.locator('#rcheck-status')).toContainText('R script downloaded');
  await page.locator('#eff-se').fill('0.3');
  await expect(page.locator('#rcheck-status')).toHaveText('');
  // and again for Reset all
  await Promise.all([page.waitForEvent('download'), page.locator('#rcheck-dl').click()]);
  await expect(page.locator('#rcheck-status')).toContainText('R script downloaded');
  // WebKit: the hidden file input of the neighbouring Load label overlaps the button, so click via the DOM.
  await page.locator('#btn-reset').evaluate(el => el.click());
  await expect(page.locator('#rcheck-status')).toHaveText('');
});
