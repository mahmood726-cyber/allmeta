/** Forest plot: a table of 100,000 rows must be refused with a plain message, not throw "Maximum call stack size exceeded". */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

async function setData(page, n) {
  await page.evaluate(n => {
    const r = ['label,est,se'];
    for (let i = 0; i < n; i++) r.push('S' + i + ',' + (0.1 + (i % 7) / 50) + ',' + (0.1 + (i % 5) / 40));
    const e = document.getElementById('f-data'); e.value = r.join('\n');
    e.dispatchEvent(new Event('input', { bubbles: true }));
  }, n);
  await page.waitForTimeout(3000);
}

test('100,000 rows: no uncaught error, plain refusal in the warning area', async ({ page }) => {
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(BASE + '/forest-plot/index.html', { waitUntil: 'load' });
  await page.waitForTimeout(800);
  await setData(page, 100000);
  expect(errs).toEqual([]);
  const w = page.locator('#warn-banner');
  await expect(w).toBeVisible();
  await expect(w).toContainText(/at most 20,000 studies/);
});

test('normal input is unchanged (example and 200 rows still pool)', async ({ page }) => {
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(BASE + '/forest-plot/index.html', { waitUntil: 'load' });
  await page.waitForTimeout(800);
  await setData(page, 200);
  expect(errs).toEqual([]);
  await expect(page.locator('#warn-banner')).not.toBeVisible();
  await expect(page.locator('#svg-host svg').first()).toBeVisible();
});
