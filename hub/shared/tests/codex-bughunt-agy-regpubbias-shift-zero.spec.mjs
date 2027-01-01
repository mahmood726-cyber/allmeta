// Narrow-interval no-bias dataset: the verdict printed "(shift -0.00)" (2 decimals, negative zero) while the
// MEASURED SHIFT card directly below showed -0.0005.
import { test, expect } from '@playwright/test';

test('registry-pubbias: no-bias verdict prints the same shift as the Measured shift card', async ({ page }) => {
  await page.goto('/registry-pubbias/index.html');
  await page.fill('#f-pub', 'S1, -0.010, 0.001\nS2, -0.011, 0.0012\nS3, -0.0105, 0.0015\nS4, -0.0102, 0.0011');
  await page.fill('#f-ghost', 'G1, -0.013, 0.0012');
  await page.click('#btn-run');
  const verdict = page.locator('#result .verdict');
  await expect(verdict).toContainText('no bias');
  const r = await page.evaluate(() => window.__lastRPB);
  expect(r.classification).toBe('no-bias');
  const shift = r.measuredShift.toFixed(r.decimals);
  expect(shift).toMatch(/^-0\.000[1-9]/);
  const txt = await verdict.innerText();
  expect(txt).not.toContain('shift -0.00)');
  expect(txt).toContain('shift ' + shift + ')');
  await expect(page.locator('#result .stat', { hasText: 'Measured shift' })).toContainText(shift);
});

test('registry-pubbias: a shift that rounds to zero is never printed with a minus sign', async ({ page }) => {
  await page.goto('/registry-pubbias/index.html');
  await page.fill('#f-pub', 'A, 0.40, 0.20\nB, 0.30, 0.20\nC, 0.35, 0.20\nD, 0.33, 0.20');
  await page.fill('#f-ghost', 'G, 0.3400, 0.20');
  await page.click('#btn-run');
  const r = await page.evaluate(() => window.__lastRPB);
  expect(r.classification).toBe('no-bias');
  const txt = await page.locator('#result .verdict').innerText();
  expect(txt).not.toMatch(/shift -0\.0+\)/);
});
