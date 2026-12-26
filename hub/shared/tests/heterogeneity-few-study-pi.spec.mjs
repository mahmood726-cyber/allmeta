// Heterogeneity page: on request, a few-study prediction interval from the Edgington confidence distribution.
import { test, expect } from '@playwright/test';
const DATA = 'S1, 0.10, 0.20\nS2, 0.45, 0.18\nS3, -0.20, 0.22\nS4, 0.60, 0.25\nS5, 0.30, 0.15';

async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/heterogeneity/index.html');
  await page.locator('#src, textarea').first().fill(DATA);
  await page.locator('#btn-run').click();
  await expect(page.locator('#stats-wrap')).toContainText('95% PI (model SE + t)');
  return errors;
}
test('the few-study interval is computed on request, is wider than the t-based PI, and is reproducible', async ({ page }) => {
  const errors = await open(page);
  await page.locator('#fewpi-mount summary').click();
  await page.locator('#fewpi-run').click();
  const first = await page.locator('#fewpi-out strong').textContent();
  expect(first).toMatch(/^95% prediction interval \(Edgington\): \[-?\d/);
  const [lo, hi] = first.match(/-?\d+\.\d+/g).map(Number);
  const t = (await page.locator('#stats-wrap').textContent()).match(/95% PI \(model SE \+ t\)\s*\[(-?[\d.]+), (-?[\d.]+)\]/);
  expect(hi - lo).toBeGreaterThan(Number(t[2]) - Number(t[1]));
  await page.locator('#fewpi-run').click();
  expect(await page.locator('#fewpi-out strong').textContent()).toBe(first); // same seed, same draws
  expect(errors).toEqual([]);
});
test('with two studies it says what it needs; changing the data removes a stale result', async ({ page }) => {
  await open(page);
  await page.locator('#fewpi-mount summary').click();
  await page.locator('#fewpi-run').click();
  await expect(page.locator('#fewpi-out strong')).toBeVisible();
  await page.locator('textarea').first().fill(DATA + '\nS6, 0.9, 0.2');
  await page.locator('#btn-run').click();
  await expect(page.locator('#fewpi-out strong')).toHaveCount(0, { timeout: 3000 });
  await page.locator('textarea').first().fill('S1, 0.10, 0.20\nS2, 0.45, 0.18');
  await page.locator('#btn-run').click();
  await page.locator('#fewpi-run').click();
  await expect(page.locator('#fewpi-status')).toContainText('at least 3 studies');
});
