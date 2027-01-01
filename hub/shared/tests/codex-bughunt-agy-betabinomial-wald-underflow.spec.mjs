// An underflowing Wald p must show "< 0.0001" (as neighbouring pages do), not "Wald 0.00".
import { test, expect } from '@playwright/test';

const fit = async (page, rows) => {
  await page.goto('/beta-binomial-ma/index.html');
  await page.fill('#src', rows);
  await page.click('#btn-run');
  return page.locator('#results tbody tr', { hasText: 'p-value for OR = 1' });
};

test('Beta-binomial: underflowing Wald p shows "< 0.0001"', async ({ page }) => {
  const row = await fit(page, 'S1,5000,10000,500,10000\nS2,5100,10000,550,10000\nS3,4950,10000,480,10000\nS4,5050,10000,520,10000');
  await expect(row).toContainText('Wald');
  const t = await row.innerText();
  expect(t).toContain('Wald < 0.0001');
  expect(t).not.toContain('Wald 0.00');
  expect(t).toMatch(/likelihood ratio (< 0\.0001|\d\.\d{2,3}(e-\d+)?)/);
});

test('Beta-binomial: ordinary p-values are unchanged (3 significant digits)', async ({ page }) => {
  const row = await fit(page, 'S1,12,100,15,100\nS2,20,150,22,150\nS3,8,80,9,80\nS4,30,200,28,200');
  await expect(row).toContainText('Wald');
  expect(await row.innerText()).toMatch(/Wald \d\.\d{2,3}(e-\d+)?\s.*likelihood ratio \d\.\d{2,3}(e-\d+)?/s);
});
