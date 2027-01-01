import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('meta-regression methods text does not claim equal weights for Q_E', async ({ page }) => {
  await page.goto(BASE + '/meta-regression/index.html', { waitUntil: 'load' });
  await page.click('#btn-example');
  await page.waitForFunction(() => window._almLastQE && window._almLastQE());
  // Unequal SEs => unequal inverse-variance weights are what Q_E really uses.
  const text = await page.evaluate(() => document.getElementById('methods-panel').textContent);
  expect(text).toContain('Q_E');
  expect(text).not.toMatch(/equal\s*\(inverse sampling variance\)\s*weights/i);
  expect(text).toMatch(/inverse sampling variance weights/i);
});
