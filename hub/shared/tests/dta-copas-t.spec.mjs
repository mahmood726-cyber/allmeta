// dta-glmm page, panel "Publication bias: what if studies are missing?" (Hu et al. 2026) in the browser.
import { test, expect } from '@playwright/test';

test.setTimeout(240000);
async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errors.push(m.text()); });
  await page.goto('/dta-glmm/index.html');
  await expect(page.locator('#tbl-main')).toBeVisible();
  return errors;
}
const SMALL = 'study,TP,FN,FP,TN\nA<img src=x onerror=alert(1)>,17,7,0,12\nB,19,10,3,24\nC,31,4,6,36\nD,14,1,2,23\nE,19,6,2,34\nF,8,23,1,16\nG,35,2,0,10\nH,17,1,2,16';
async function data(page, text) { await page.locator('#f-data').fill(text); await page.locator('#btn-run').click(); }
async function analyse(page, stat, ps) {
  await page.locator('#cpt-stat').selectOption(stat); await page.locator('#cpt-ps').fill(ps); await page.locator('#cpt-run').click();
  await expect(page.locator('#cpt-status')).toContainText('up to date', { timeout: 200000 });
}

test('CD64 example: p = 1 is the page\'s own fit, p = 0.2 is close to the paper', async ({ page }) => {
  const errors = await open(page);
  await page.locator('#f-example').selectOption('CD64');
  await expect(page.locator('#result')).toContainText('27 studies');
  await analyse(page, 'dor', '0.6 0.2');
  const [fit, res] = await page.evaluate(() => [window.__almDtaGlmm.fit, window.__almDtaCopasT]);
  expect(res.rows.map(r => r.p)).toEqual([1, 0.6, 0.2]);
  expect(res.rows[0].summary.sens).toBe(fit.sens.estimate);
  expect(res.rows[0].summary.spec).toBe(fit.spec.estimate);
  expect(res.rows[0].value).toBe(fit.logLik);
  expect(res.rows[0].summary.sauc).toBeCloseTo(0.925, 3);
  expect(Math.abs(res.rows[2].summary.sauc - 0.827)).toBeLessThan(0.004);
  expect(Math.abs(res.rows[2].normalSauc - 0.771)).toBeLessThan(0.002);
  const rows = page.locator('#cpt-table tbody tr');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText('0.925');
  await expect(page.locator('#cpt-plot svg')).toBeVisible();
  await expect(page.locator('#cpt-result')).not.toContainText('NaN');
  expect(errors).toEqual([]);
});

test('results are cleared when the data, the options or the panel settings change', async ({ page }) => {
  await open(page);
  await data(page, SMALL);
  await analyse(page, 'sens', '0.5');
  await expect(page.locator('#cpt-table')).toBeVisible();
  await page.locator('#cpt-ps').fill('0.7');
  await expect(page.locator('#cpt-table')).toHaveCount(0);
  await expect(page.locator('#cpt-status')).toContainText('settings changed');
  await page.locator('#cpt-run').click();
  await expect(page.locator('#cpt-status')).toContainText('up to date', { timeout: 100000 });
  await page.locator('#f-data').fill(SMALL + '\nI,20,4,3,30');
  await expect(page.locator('#cpt-table')).toHaveCount(0);
  await expect(page.locator('#cpt-status')).toContainText('inputs changed');
  await page.locator('#cpt-run').click();
  await expect(page.locator('#cpt-error')).toContainText('inputs changed');
  await page.locator('#btn-run').click();
  await expect(page.locator('#cpt-error')).toHaveCount(0);
});

test('a running calculation can be cancelled', async ({ page }) => {
  await open(page);
  await page.locator('#cpt-run').click();
  await expect(page.locator('#cpt-cancel')).toBeEnabled();
  await page.locator('#cpt-cancel').click();
  await expect(page.locator('#cpt-status')).toContainText('Cancelled');
  await expect(page.locator('#cpt-run')).toBeEnabled();
  await expect(page.locator('#cpt-table')).toHaveCount(0);
});

test('unusable input is refused in words', async ({ page }) => {
  const errors = await open(page);
  for (const [ps, msg] of [['', 'at least one'], ['1', 'below 1'], ['1.5', 'between 0.1 and 1'], ['0,5', '"0" is not'], ['abc', '"abc" is not'], ['0.9 0.8 0.7 0.6 0.5 0.4', 'at most 5']]) {
    await page.locator('#cpt-ps').fill(ps); await page.locator('#cpt-run').click();
    await expect(page.locator('#cpt-error')).toContainText(msg);
  }
  await page.locator('#cpt-ps').fill('0.6');
  await page.locator('#f-example').selectOption('kearon1998');
  await page.locator('#cpt-run').click();
  await expect(page.locator('#cpt-error')).toContainText('needs both groups in every study');
  await data(page, SMALL.split('\n').slice(0, 5).join('\n'));
  await page.locator('#cpt-run').click();
  await expect(page.locator('#cpt-error')).toContainText('At least 5 studies');
  await data(page, SMALL.replace('B,19,10,3,24', 'A<img src=x onerror=alert(1)>2,9,3,0,0'));
  await page.locator('#cpt-run').click();
  await expect(page.locator('#cpt-error')).toContainText('A<img src=x onerror=alert(1)>2');
  await expect(page.locator('#cpt-result img')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('no sideways scrolling at 390 px with results shown', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await data(page, SMALL);
  await analyse(page, 'spec', '0.7, 0.4');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
