// Fractional polynomial panel of dose-response-ma in the browser: the note on a derived shift (see unit/rbug-drm-fp-shift-unit.test.mjs).
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('a derived, non-zero shift is explained; a typed shift is not', async ({ page }) => {
  test.setTimeout(120000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(ALM_BASE_URL + '/dose-response-ma/index.html', { waitUntil: 'load' });
  await page.fill('#fp-powers', '0, 1');
  await page.click('#fp-run'); await expect(page.locator('#fp-out')).toBeVisible({ timeout: 60000 });
  await expect(page.locator('#fp-headline')).toContainText('x = (dose + 0.1) / 10');
  await expect(page.locator('#fp-msg')).toContainText('The shift 0.1 was derived from the doses as dosresmeta derives it');
  await expect(page.locator('#fp-msg')).toContainText('type a shift');
  const before = await page.locator('#fp-pred').innerText();
  await page.fill('#fp-shift', '0.1');
  await page.click('#fp-run'); await expect(page.locator('#fp-out')).toBeVisible({ timeout: 60000 });
  await expect(page.locator('#fp-msg')).not.toContainText('was derived');
  expect(await page.locator('#fp-pred').innerText()).toBe(before);   // the same shift typed gives the same numbers
  expect(errors).toEqual([]);
});
