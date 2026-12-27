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

test('a P value of the next clause is not given to the estimate', async ({ page }) => {
  expect(await pCells(page, 'HR 0.85 (95% CI 0.74-0.97); median age was similar (P=0.60)')).toEqual(['\u2014']);
  expect(await pCells(page, 'HR 0.85 (95% CI 0.74-0.97), and bleeding was more common (P=0.04)')).toEqual(['\u2014']);
  expect(await pCells(page, 'HR 0.85 (95% CI 0.74-0.97; two-sided P = .02)')).toEqual(['0.02']);
  expect(await pCells(page, 'HR 0.85 (95% CI 0.74-0.97) for death and stroke (P=0.02)')).toEqual(['0.02']);
});

test('a P value in scientific notation is not read as its mantissa', async ({ page }) => {
  for (const p of ['P = 3.2 \u00d7 10\u22128', 'P=3.2e-8', 'P-value = 3.2 x 10^-8']) expect(await pCells(page, `HR 0.70 (95% CI 0.60-0.80; ${p})`), p).toEqual(['3.2e-8']);
  for (const p of ['P<10^-8', 'P<10\u22128']) expect(await pCells(page, `HR 0.70 (95% CI 0.60-0.80; ${p})`), p).toEqual(['<1e-8']);
});
