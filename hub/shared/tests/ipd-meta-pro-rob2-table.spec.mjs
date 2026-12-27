// IPD-Meta-Pro, "ROB-2 Risk of Bias Assessment" on the real page: any High domain makes the overall High, also while other
// domains are not judged, in the table and in what is saved for the reports. No button opens the table yet, so the test calls
// the page's own assessRiskOfBias() and then clicks the cells.
import { test, expect } from '@playwright/test';

test('one High domain among unjudged ones gives High; without a High, the table follows the other ratings', async ({ page }) => {
  await page.goto('/IPD-Meta-Pro/ipd-meta-pro.html');
  await page.waitForFunction(() => typeof assessRiskOfBias === 'function' && typeof loadExampleData === 'function');
  await page.evaluate(() => { loadExampleData('binary'); assessRiskOfBias(); });
  const row = page.locator('#robTable tbody tr').first(), overall = row.locator('.rob-overall');
  const click = async (domain, n) => { for (let i = 0; i < n; i++) await row.locator(`[data-domain=${domain}]`).dispatchEvent('click'); };
  await expect(overall).toHaveText('?');
  await click('d3', 3);                       // ? -> Low -> Some concerns -> High; the other four stay "?"
  await expect(overall).toHaveText('High');
  for (const d of ['d1', 'd2', 'd4', 'd5']) await click(d, 1);
  await expect(overall).toHaveText('High');
  const saved = await page.evaluate(() => { saveROBAssessment(); return Object.values(APP.robAssessment)[0]; });
  expect(saved).toEqual({ d1: 'low', d2: 'low', d3: 'high', d4: 'low', d5: 'low', overall: 'high' });
  await click('d3', 1);                       // back to "?"
  await expect(overall).toHaveText('?');
  await click('d3', 1);
  await expect(overall).toHaveText('Low');
});
