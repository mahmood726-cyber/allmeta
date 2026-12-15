/**
 * rve-meta joint robust Wald test (HTZ) panel: after a fit the page offers a
 * joint test of the ticked coefficients and shows HTZ, naive F, naive Fp and chi-square
 * results that match the base-R reference (rve-meta/tests/htz-wald-reference.R,
 * corrdat case: males + college + binge = 0). The coefficient table is unchanged.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const PAGE = ALM_BASE_URL + '/rve-meta/index.html';

test('HTZ joint test on the corrdat example matches the R reference', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(PAGE, { waitUntil: 'load' });
  await page.evaluate(() => { try { localStorage.clear(); } catch (_) {} });
  await page.click('#btn-example');
  await expect(page.locator('#coef-body tr')).toHaveCount(4);
  await expect(page.locator('#wald-panel')).toBeVisible();
  // Default: every moderator ticked, intercept not.
  await expect(page.locator('#wald-panel .wald-coef:checked')).toHaveCount(3);
  await expect(page.locator('#wald-panel .wald-coef').first()).not.toBeChecked();
  await page.click('#btn-wald');
  const htz = page.locator('#wald-table tr[data-test="HTZ"] td');
  // R (htz-wald-reference.R): F_HTZ = 2.154270, df = (3, 18.6154), p = 0.127725
  await expect(htz.nth(0)).toHaveText('2.154');
  await expect(htz.nth(1)).toHaveText('3');
  await expect(htz.nth(2)).toHaveText('18.62');
  await expect(htz.nth(3)).toHaveText('0.128');
  // clubSandwich Naive-F: 2.3857 on (3, m - 1 = 38), p = 0.0842; Naive-Fp: (3, m - p = 35), p = 0.0857; chi-square p = 0.0671
  await expect(page.locator('#wald-table tr[data-test="naive-F"] td').nth(2)).toHaveText('38');
  await expect(page.locator('#wald-table tr[data-test="naive-F"] td').nth(3)).toHaveText('0.084');
  await expect(page.locator('#wald-table tr[data-test="naive-Fp"] td').nth(2)).toHaveText('35');
  await expect(page.locator('#wald-table tr[data-test="naive-Fp"] td').nth(3)).toHaveText('0.086');
  await expect(page.locator('#wald-table tr[data-test="chisq"] td').nth(3)).toHaveText('0.067');
  const res = await page.evaluate(() => document.getElementById('wald-panel').__almWald);
  expect(Math.abs(res.HTZ.F - 2.1542701) < 1e-6).toBe(true);
  // Refit clears and rebuilds the panel; untick everything -> a refusal, not a result.
  await page.click('#btn-example-small');
  await expect(page.locator('#wald-result')).toBeEmpty();
  for (const b of await page.locator('#wald-panel .wald-coef').all()) await b.uncheck();
  await page.click('#btn-wald');
  await expect(page.locator('#wald-result .err')).toContainText('at least one');
  expect(errors).toEqual([]);
});

// Codex re-review of fb15a24e: with an uncentred moderator (small example, dose_weeks + 2000) the panel threw
// "Cannot read properties of null". clubSandwich 0.7.0 gives the same HTZ test as for the centred data:
// F 5.128 on (2, 1.049), p 0.287.
test('HTZ joint test with an uncentred moderator (dose_weeks + 2000) matches clubSandwich', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(PAGE, { waitUntil: 'load' });
  await page.evaluate(() => { try { localStorage.clear(); } catch (_) {} });
  await page.click('#btn-example-small');
  await expect(page.locator('#wald-panel')).toBeVisible();
  await page.evaluate(() => {
    const src = document.getElementById('src');
    const lines = src.value.trim().split(/\r?\n/);
    src.value = lines.map(l => { const c = l.split(','), v = Number(c[c.length - 1]); if (Number.isFinite(v)) c[c.length - 1] = String(2000 + v); return c.join(','); }).join('\n');
  });
  await page.click('#btn-run');
  await expect(page.locator('#wald-panel .wald-coef:checked')).toHaveCount(2);
  await page.click('#btn-wald');
  const htz = page.locator('#wald-table tr[data-test="HTZ"] td');
  await expect(htz.nth(0)).toHaveText('5.128');
  await expect(htz.nth(1)).toHaveText('2');
  await expect(htz.nth(2)).toHaveText('1.05');
  await expect(htz.nth(3)).toHaveText('0.287');
  await expect(page.locator('#wald-result .err')).toHaveCount(0);
  expect(errors).toEqual([]);
});

// Five studies, three study-level moderators (m = p + 1): HTZ denominator df is exactly 0, so there is no test.
// Rounding left it at ~4e-14 and the page showed "HTZ F 0.000, p 1.000" next to a naive F of 3.77.
const DF0 = '1,0.53,0.04,1,43,31\n2,0.16,0.09,12,20,3.4\n3,-0.3,0.05,10,0,39\n3,-0.19,0.11,10,0,39\n4,0.28,0.07,22,2.5,15\n4,0.6,0.08,22,2.5,15\n5,-0.04,0.03,14,3,34\n5,0.2,0.05,14,3,34\n5,0.49,0.06,14,3,34\n5,0.64,0.09,14,3,34';
test('HTZ with zero denominator df is shown as unavailable, not p = 1.000', async ({ page }) => {
  await page.goto(PAGE, { waitUntil: 'load' });
  await expect(page.locator('#wald-panel')).toBeVisible();
  await page.fill('#src', DF0);
  await page.click('#btn-run');
  await page.click('#btn-wald');
  const htz = page.locator('#wald-table tr[data-test="HTZ"] td');
  await expect(htz.nth(0)).toHaveText('—');
  await expect(htz.nth(3)).toHaveText('—');
  await expect(page.locator('#wald-warning')).toContainText('HTZ test unavailable');
});

test('joint test: refused while inputs are edited but not refitted; changing a tick clears the old result', async ({ page }) => {
  await page.goto(PAGE, { waitUntil: 'load' });
  await expect(page.locator('#wald-panel')).toBeVisible();
  await page.click('#btn-example-small');
  await page.click('#btn-wald');
  await expect(page.locator('#wald-table')).toBeVisible();
  await page.locator('#wald-panel .wald-coef').nth(1).uncheck();
  await expect(page.locator('#wald-result')).toBeEmpty();
  await page.fill('#f-rho', '0.2');
  await page.click('#btn-wald');
  await expect(page.locator('#wald-result .err')).toContainText('Inputs changed');
  await expect(page.locator('#wald-table')).toHaveCount(0);
  await page.click('#btn-run');
  await page.click('#btn-wald');
  await expect(page.locator('#wald-table')).toBeVisible();
});
