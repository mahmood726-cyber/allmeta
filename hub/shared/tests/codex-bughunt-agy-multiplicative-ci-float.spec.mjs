import { test, expect } from '@playwright/test';

async function compute(page, se) {
  await page.goto('/multiplicative-ma/index.html');
  await page.locator('#scale').selectOption('exp');
  await page.locator('#data').fill('0.0, ' + se + ', S1\n0.1, ' + se + ', S2');
  await page.locator('#btn-run').click();
  await expect(page.locator('#interp')).toContainText('Multiplicative (UWLS) is highlighted');
  const out = (await page.locator('#out').innerText()).replace(/\s+/g, ' ');
  const body = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
  const m = /The additive random-effects estimate was .*?\)\./.exec(body);
  return { out, methods: m ? m[0] : body };
}

test('huge exponentiated limit is shown compactly, not as a 17-digit float (SE 60)', async ({ page }) => {
  const r = await compute(page, '60');
  expect(r.out).not.toMatch(/\d\.\d{10,}/);
  expect(r.out).toMatch(/e\+36/);
  expect(r.methods).not.toMatch(/\d\.\d{10,}/);
  expect(r.methods).toMatch(/e\+36/);
});

test('overflowing limit is a dash in BOTH the table and the Methods text, never "Infinity" (SE 600)', async ({ page }) => {
  const r = await compute(page, '600');
  expect(r.out).not.toContain('Infinity');
  expect(r.out).toContain('—');
  expect(r.methods).not.toContain('Infinity');
  expect(r.methods).toContain('—');
});

test('ordinary exponentiated values are unchanged (3 decimals)', async ({ page }) => {
  const r = await compute(page, '0.1');
  expect(r.out).toMatch(/1\.051 \(\d\.\d{3}, \d\.\d{3}\)/);
});
