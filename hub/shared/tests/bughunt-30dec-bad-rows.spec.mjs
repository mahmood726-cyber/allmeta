/** One unreadable row blocks the analysis on meta-regression and HSROC (as on forest plot, NMA, pub-bias). */
import { test, expect } from '@playwright/test';

test('meta-regression: an unreadable row blocks the fit and says so', async ({ page }) => {
  await page.goto('/meta-regression/index.html');
  await page.waitForTimeout(500);
  await page.locator('#f-data').fill('A,-0.5,0.2,10\nB,-0.4,0.15,\nC,-0.3,0.25,30\nD,-0.1,0.2,40\nE,0.0,0.3,50');
  await page.locator('#btn-run').click();
  await page.waitForTimeout(900);
  const t = await page.locator('body').innerText();
  expect(t).toContain('Analysis blocked');
  expect(t).not.toMatch(/PERMUTATION P/i);
});

test('HSROC: an unreadable row blocks the fit and says so', async ({ page }) => {
  await page.goto('/hsroc/index.html');
  await page.waitForTimeout(500);
  await page.locator('#f-data').fill('S1,45,8,5,92\nS2,-3,12,9,101\nS3,60,15,7,118\nS4,29,5,6,60\nS5,51,20,4,125');
  await page.locator('#f-data').dispatchEvent('input');
  await page.locator('#btn-run').click();
  await page.waitForTimeout(1200);
  const t = await page.locator('body').innerText();
  expect(t).toContain('Analysis blocked');
  expect(t).not.toContain('Pooled Sensitivity');
});

const HSROC = ['S1,45,8,5,92', 'S2,33,12,9,101', 'S3,60,15,7,118', 'S4,29,5,6,60', 'S5,51,20,4,125'];
async function hsroc(page, rows) {
  await page.locator('#f-data').fill(rows.join('\n'));
  await page.locator('#btn-run').click();
}
test('HSROC: an unreadable FIRST study is not taken for a heading, and "33abc" is not 33', async ({ page }) => {
  await page.goto('/hsroc/index.html');
  await page.waitForTimeout(500);
  for (const first of ['S1,-45,8,5,92', 'S1,NA,8,5,92', 'S1,,8,5,92', 'S1,NA,NA,NA,NA', 'S1,45abc,8,5,92']) {
    await hsroc(page, [first, ...HSROC.slice(1)]);
    await expect(page.locator('body'), first).toContainText('Analysis blocked');
    await expect(page.locator('body'), first).toContainText('Line 1:');
    await hsroc(page, HSROC);
    await expect(page.locator('body')).not.toContainText('Analysis blocked');
  }
  await hsroc(page, ['study,TP,FP,FN,TN', ...HSROC]);
  await expect(page.locator('body')).toContainText('Pooled Sensitivity', { ignoreCase: true });
});

test('meta-regression: a first line with other column names does not block, a first study without a number does', async ({ page }) => {
  const rows = ['A,-0.5,0.2,10', 'B,-0.4,0.15,20', 'C,-0.3,0.25,30', 'D,-0.1,0.2,40', 'E,0.0,0.3,50'];
  await page.goto('/meta-regression/index.html');
  await page.waitForTimeout(500);
  await page.locator('#f-data').fill(['study,yi,sei,year', ...rows].join('\n'));
  await page.locator('#btn-run').click();
  await expect(page.locator('body')).toContainText('Line 1 was read as column names');
  await expect(page.locator('body')).not.toContainText('Analysis blocked');
  await page.locator('#f-data').fill(['A,NA,NA,NA', ...rows.slice(1)].join('\n'));
  await page.locator('#btn-run').click();
  await expect(page.locator('body')).toContainText('Analysis blocked');
});
