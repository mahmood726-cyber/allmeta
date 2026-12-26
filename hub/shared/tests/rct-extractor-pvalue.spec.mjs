/** rct-extractor offline engine: each estimate shows its own P value, with its operator. */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

async function pCells(page, text) {
  await page.goto(BASE + '/rct-extractor/');
  await page.check('#use-native');
  await page.fill('#text', text);
  await page.click('#btn-run');
  await expect(page.locator('#native-note')).toBeVisible();
  return page.locator('#res-body tr td:nth-child(5)').allInnerTexts();
}

test('a P value reported for the next result is not given to this one', async ({ page }) => {
  expect(await pCells(page, 'Death: HR 0.85 (95% CI 0.74-0.97). Stroke: HR 1.20 (95% CI 0.90-1.60; P=0.30).')).toEqual(['—', '0.3']);
  expect(await pCells(page, 'HR 0.85 (95% CI 0.74-0.97). Mean age differed between centres (P=0.04).')).toEqual(['—']);
});

test('JAMA style without a leading zero is read', async ({ page }) => {
  expect(await pCells(page, 'HR, 0.85 [95% CI, 0.74-0.97]; P = .02')).toEqual(['0.02']);
  expect(await pCells(page, 'HR, 0.85 [95% CI, 0.74-0.97]; P < .001')).toEqual(['<0.001']);
});

test('the operator is kept: P>0.05 is not P = 0.05', async ({ page }) => {
  expect(await pCells(page, 'HR 0.90 (95% CI 0.80\u20131.01; P>0.05)')).toEqual(['>0.05']);
  expect(await page.evaluate(() => window.LAST_EXTRACTIONS[0].p_value)).toBe(null);
  expect(await pCells(page, 'odds ratio 0\u00b772, 95% CI 0\u00b755\u20130\u00b794; p=0\u00b7016')).toEqual(['0.016']);
  expect(await pCells(page, 'RR 0.88 (95% CI 0.79 to 0.98). P=0.02 for superiority.')).toEqual(['0.02']);
});
