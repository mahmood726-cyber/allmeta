// The plotted curve is the Rutter-Gatsonis HSROC curve implied by the bivariate fit, not the conditional-mean
// (regression) curve; the method notes must not claim otherwise.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const DATA = 'label,TP,FP,FN,TN\nA,10,0,0,10\nB,8,2,2,8\nC,7,3,3,7\nD,9,1,1,9\nE,6,4,4,6';

test('method notes describe the Rutter-Gatsonis curve that is plotted, not a conditional-mean curve', async ({ page }) => {
  await page.goto('/hsroc/index.html');
  await page.locator('#f-data').fill(DATA);
  await page.locator('#btn-run').click();
  await expect(page.locator('#sroc-host polyline').first()).toBeVisible();
  const footer = await page.locator('.footer-note').first().innerText();
  expect(footer).not.toMatch(/conditional mean/i);
  expect(footer).not.toMatch(/locus of \(FPR, Se\) pairs/);
  expect(footer).toMatch(/Rutter.Gatsonis curve/);
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Methods+Results (.md)', exact: true }).click();
  const md = readFileSync(await (await dl).path(), 'utf8');
  expect(md).not.toMatch(/conditional mean/i);
});
