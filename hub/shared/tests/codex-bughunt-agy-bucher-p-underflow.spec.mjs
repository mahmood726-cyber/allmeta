// Extreme z (p underflows to 0) must not display "p = 0.000"; the page shows "< 0.0001" like neighbouring pages.
import { test, expect } from '@playwright/test';

async function compute(page, dAC, seAC) {
  await page.goto('/bucher/index.html');
  await page.selectOption('#scale', 'raw');
  await page.fill('#dAC', String(dAC));
  await page.fill('#seAC', String(seAC));
  await page.fill('#dBC', '0');
  await page.fill('#seBC', '0.1');
  await page.click('#btn-run');
}

test('Bucher: underflowing p shows "< 0.0001", not 0.000, in table and Methods text', async ({ page }) => {
  await compute(page, -6.0, 0.1);
  const cell = page.locator('#body tr').nth(2).locator('td').nth(4);
  await expect(cell).toHaveText('< 0.0001');
  const text = await page.evaluate(() => window.__almMethodsPanel.current().text);
  expect(text).toContain('p < 0.0001.');
  expect(text).not.toMatch(/p = 0\.000\b/);
});

test('Bucher: ordinary p is unchanged', async ({ page }) => {
  await compute(page, -0.4, 0.1);
  const cell = page.locator('#body tr').nth(2).locator('td').nth(4);
  await expect(cell).toHaveText(/^0\.\d{3}$|^\d\.\d{3}e-\d+$/);
  const text = await page.evaluate(() => window.__almMethodsPanel.current().text);
  expect(text).toMatch(/; p = [0-9.e-]+\./);
});
