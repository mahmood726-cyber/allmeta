// A specification whose p underflows to 0 must show "< 0.0001" (as neighbouring pages do), not "0.00e+0".
import { test, expect } from '@playwright/test';

const run = async (page, rows) => {
  await page.goto('/vibration-of-effects/index.html');
  await page.fill('#data', 'study,yi,sei,era\n' + rows);
  await page.fill('#factors', 'era: all | exclude early');
  await page.selectOption('#scale', 'difference');
  await page.click('#btn-run');
  await page.locator('#detail details summary').click();
};

test('VoE: underflowing p in All specifications shows "< 0.0001"', async ({ page }) => {
  await run(page, 'S1,-10,0.1,early\nS2,-10.2,0.1,early\nS3,-9.8,0.1,later\nS4,-10.1,0.1,later');
  const first = await page.evaluate(() => window.__almVoE.last().specs[0]);
  expect(first.p).toBe(0);
  expect(first.mlog10p).toBeGreaterThan(300);
  const row = await page.locator('#spectable tbody tr').first().innerText();
  expect(row).toContain('< 0.0001');
  expect(row).not.toContain('0.00e+0');
});

test('VoE: ordinary and small-but-nonzero p are unchanged', async ({ page }) => {
  await run(page, 'S1,0.1,0.2,early\nS2,0.3,0.2,early\nS3,-0.1,0.2,later\nS4,0.2,0.2,later');
  const row = await page.locator('#spectable tbody tr').first().innerText();
  expect(row).toMatch(/\t0\.\d{4}\t/);
  expect(row).not.toContain('< 0.0001');
});
