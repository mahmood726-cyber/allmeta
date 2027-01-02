import { test, expect } from '@playwright/test';
const B = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('multiplicative-ma: an estimate that rounds to zero prints 0.000, never -0.000', async ({ page }) => {
  await page.goto(B + '/multiplicative-ma/index.html');
  await page.locator('#data').fill('-0.0002, 0.10\n0.0001, 0.12\n-0.0004, 0.15\n-0.0001, 0.11');
  await page.locator('#btn-run').click();
  await expect(page.locator('main')).toContainText('Multiplicative (UWLS)');
  const t = await page.locator('main').innerText();
  expect(t).not.toMatch(/-0\.000(?!\d)/);
});

test('multilevel-ma: a value that rounds to zero prints 0.000, never -0.000', async ({ page }) => {
  await page.goto(B + '/multilevel-ma/index.html');
  await page.locator('#src').fill('1, -0.0002, 0.10, A\n1, 0.0001, 0.12, A\n2, -0.0004, 0.15, A\n2, -0.0001, 0.11, A\n3, -0.0003, 0.2, A\n3, 0.0002, 0.1, A');
  await page.locator('#btn-run').click();
  await page.waitForTimeout(1500);
  const t = await page.locator('main').innerText();
  expect(t).not.toMatch(/-0\.0+(?![\d])/);
});
