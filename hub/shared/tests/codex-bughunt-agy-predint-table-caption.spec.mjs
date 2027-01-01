import { test, expect } from '@playwright/test';

async function studiesTable(page, exp) {
  await page.goto('/prediction-interval-ma/index.html');
  await page.locator('#f-exp').setChecked(exp);
  await page.locator('#btn-run').click();
  await expect(page.locator('#tbl-studies tbody tr').first()).toBeVisible();
  return {
    caption: (await page.locator('#tbl-studies caption').innerText()).replace(/\s+/g, ' '),
    headers: (await page.locator('#tbl-studies thead th').allInnerTexts()).map(t => t.trim()),
    row1: (await page.locator('#tbl-studies tbody tr').first().locator('td, th').allInnerTexts()).map(t => t.trim())
  };
}

test('with exp() on, the studies table says effects are exponentiated and the SE is on the analysis scale', async ({ page }) => {
  const t = await studiesTable(page, true);
  expect(t.row1[1]).toBe('0.4135');          // exp(-0.8832): effect is exponentiated
  expect(t.row1[2]).toBe('0.1998');          // SE stays on the entered (log) scale
  expect(t.caption).not.toMatch(/as entered/i);
  expect(t.caption).toMatch(/exponentiated/i);
  expect(t.headers[2]).toMatch(/analysis scale/i);
});

test('with exp() off, caption and headers are unchanged', async ({ page }) => {
  const t = await studiesTable(page, false);
  expect(t.row1[1]).toBe('-0.8832');
  expect(t.caption).toBe('Studies as entered (fixed-effect weights)');
  expect(t.headers).toEqual(['Study', 'Effect', 'Standard error', '95% interval', 'Weight']);
});
