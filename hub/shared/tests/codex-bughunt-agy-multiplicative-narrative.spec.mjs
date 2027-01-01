import { test, expect } from '@playwright/test';

async function compute(page, text) {
  await page.goto('/multiplicative-ma/index.html');
  await page.locator('#data').fill(text);
  await page.locator('#btn-run').click();
  await expect(page.locator('#interp')).toContainText('Multiplicative (UWLS) is highlighted');
  return {
    out: (await page.locator('#out').innerText()).replace(/\s+/g, ' '),
    interp: (await page.locator('#interp').innerText()).replace(/\s+/g, ' ')
  };
}

test('phi slightly above 1: narrative does not say "1.00 > 1"', async ({ page }) => {
  const r = await compute(page, '0.0, 0.1, S1\n0.1417, 0.1, S2');
  expect(r.out).toContain('φ = 1.004');
  expect(r.interp).not.toMatch(/φ = 1\.00 >/);
  expect(r.interp).toMatch(/φ = 1\.004 > 1/);
});

test('phi slightly below 1: narrative does not say "1.00 < 1"', async ({ page }) => {
  const r = await compute(page, '0.0, 0.1, S1\n0.1411, 0.1, S2');
  expect(r.out).toContain('φ = 0.995');
  expect(r.interp).not.toMatch(/φ = 1\.00 </);
  expect(r.interp).toMatch(/φ = 0\.995 < 1/);
});

test('phi well away from 1 keeps two decimals', async ({ page }) => {
  const r = await compute(page, '0.0, 0.1, S1\n0.5, 0.1, S2');
  expect(r.interp).toMatch(/φ = \d+\.\d{2} > 1/);
});
