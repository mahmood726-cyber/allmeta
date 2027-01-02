import { test, expect } from '@playwright/test';

test('everything-model: a between-study variance at zero is not shown as search noise (6.26e-12)', async ({ page }) => {
  await page.goto('/everything-model/');
  await page.fill('#src', 'study,time,outcome,yi,vi\nS1,t1,a,0.1,0.01\nS2,t1,a,0.3,0.01');
  await page.click('#btn-run');
  const meta = await page.locator('#meta').textContent();
  expect(meta).not.toMatch(/e-\d+/);
  expect(meta).toMatch(/τ²_δ\s*0\.0000/i);
});

test('everything-model: a real variance in small units is still shown', async ({ page }) => {
  await page.goto('/everything-model/');
  await page.fill('#src', 'study,time,outcome,yi,vi\nS1,t1,a,0.001,1e-8\nS2,t1,a,0.003,1e-8\nS3,t1,a,0.009,1e-8\nS4,t1,a,0.0005,1e-8');
  await page.click('#btn-run');
  expect(await page.locator("#meta").textContent()).toMatch(/τ²_δ\s*0\.0000[1-9]/i);
});
