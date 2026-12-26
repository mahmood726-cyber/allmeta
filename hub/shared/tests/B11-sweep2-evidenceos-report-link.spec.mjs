// B11 sweep 2: the "report JSON" link must open the report on screen (was: always data/report.json, the finerenone demo,
// even when ?report=empagliflozin-in-heart-failure was shown).
import { test, expect } from '@playwright/test';

test('report JSON link follows the ?report= topic', async ({ page }) => {
  await page.goto('/evidenceos/index.html?report=empagliflozin-in-heart-failure');
  await expect(page.locator('#verdict')).not.toHaveText('', { timeout: 10000 });
  await expect(page.locator('a[data-report-json]')).toHaveAttribute('href', './data/report-empagliflozin-in-heart-failure.json');
  const res = await page.request.get(new URL(await page.locator('a[data-report-json]').getAttribute('href'), page.url()).href);
  expect((await res.json()).topic ?? true).toBeTruthy();
});

test('report JSON link is the demo report when no topic is given', async ({ page }) => {
  await page.goto('/evidenceos/index.html');
  await expect(page.locator('a[data-report-json]')).toHaveAttribute('href', './data/report.json');
});
