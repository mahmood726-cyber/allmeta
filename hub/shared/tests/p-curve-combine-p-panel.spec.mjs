import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The "Combining p-values" panel of the p-curve page: what a user sees equals what R printed (metap 1.14, poolr 1.2-0;
// p-curve/validate/combine-p-reference.json, produced by combine-p-reference.R), results clear when an input changes,
// bad input is refused with a reason, and the p-curve analysis above is untouched.
const ref = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'p-curve', 'validate', 'combine-p-reference.json'), 'utf8'));
const set = (id) => ref.sets.find((s) => s.id === id);
const metap = (id, cs) => { const r = ref.metap.find((x) => x[0] === id && x[1] === cs); return { stat: r[2], df: r[3], p: r[4], k: r[5], extra: r[6], warn: r[7] }; };
const r17 = (v) => v.toPrecision(17);
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
test.beforeEach(async ({ page }) => { await page.goto('/p-curve/index.html'); });
const run = (page) => page.getByRole('button', { name: 'Combine p-values', exact: true });
const cell = (page, row, key) => page.locator(`#alm-comb tr[data-comb-row="${row}"] td[data-comb-key="${key}"]`);
const value = async (page, row, key) => Number(await cell(page, row, key).getAttribute('data-comb-value'));

test('keyboard user: every metap method on the teachers data equals R; the p-curve results are unchanged', async ({ page }) => {
  const s = set('teachers');
  await expect(page.locator('#comb-out')).toBeHidden();
  await expect(page.locator('#comb-csv')).toBeDisabled();
  const before = await page.locator('#main > section').nth(1).innerHTML();
  await page.locator('#comb-data').fill('p weight df\n' + s.p.map((p, i) => `${r17(p)} ${s.w[i]} ${s.dfc[i]}`).join('\n'));
  await page.locator('#comb-rank').fill('2');
  await run(page).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#comb-status')).toContainText('Combined 19 p-values with 14 methods');
  const pairs = [['sumlog', 'sumlog'], ['sumz', 'sumz'], ['sumz-weighted', 'sumz_w'], ['logitp', 'logitp'], ['meanz', 'meanz'], ['meanp', 'meanp'], ['sump', 'sump'], ['minimump', 'minimump'],
    ['maximump', 'maximump'], ['wilkinsonp', 'wilkinsonp_2'], ['votep', 'votep'], ['truncated', 'truncated_0.5'], ['invchisq', 'invchisq']];
  for (const [row, cs] of pairs) {
    const r = metap('teachers', cs);
    expect(rel(await value(page, row, 'p'), r.p), row + ' p').toBeLessThan(1e-9);
    if (typeof r.stat === 'number') expect(rel(await value(page, row, 'statistic'), r.stat), row + ' statistic').toBeLessThan(1e-9);
    expect(await value(page, row, 'k'), row + ' k').toBe(r.k);
  }
  await expect(cell(page, 'sumlog', 'p')).toHaveText(metap('teachers', 'sumlog').p < 1e-4 ? metap('teachers', 'sumlog').p.toExponential(3) : metap('teachers', 'sumlog').p.toFixed(5));
  await expect(page.locator('#comb-rcall')).toContainText('wilkinsonp(p, r = 2, alpha = 0.05)');
  await expect(page.locator('#comb-rcall')).toContainText('invchisq(p, k = df)');
  expect(await page.locator('#main > section').nth(1).innerHTML()).toBe(before);
  // changing an input clears the results and disables the download
  await page.locator('#comb-trunc').fill('0.2');
  await expect(page.locator('#comb-out')).toBeHidden();
  await expect(page.locator('#comb-csv')).toBeDisabled();
  await expect(page.locator('#comb-status')).toHaveText('Inputs changed: press Combine p-values.');
  await run(page).click();
  expect(rel(await value(page, 'truncated', 'p'), metap('teachers', 'truncated_0.2').p)).toBeLessThan(1e-9);
});

test('correlated tests: effective number of tests and unadjusted poolr functions equal R; the generalized method is within the error of R\'s table', async ({ page }) => {
  const c = ref.cors.find((x) => x.id === 'ar6_07'), k = c.k;
  const matrix = Array.from({ length: k }, (_, i) => c.R.slice(i * k, i * k + k).map(r17).join(' ')).join('\n');
  await page.locator('#comb-data').fill(c.p.map(r17).join('\n'));
  await page.locator('#comb-R').fill(matrix);
  for (const adjust of ['none', 'nyholt', 'liji', 'gao', 'galwey']) {
    await page.locator('#comb-adjust').selectOption(adjust);
    await run(page).click();
    await expect(page.locator('#comb-status')).toContainText(`adjust = "${adjust}"`);
    for (const fun of ['fisher', 'stouffer', 'invchisq', 'binomtest', 'bonferroni', 'tippett']) {
      const r = ref.poolr.find((x) => x.set === c.id && x.fun === fun && x.adjust === adjust);
      expect(rel(await value(page, 'poolr-' + fun, 'p'), r.p), adjust + ' ' + fun).toBeLessThan(1e-9);
      if (r.m !== null) await expect(cell(page, 'poolr-' + fun, 'note')).toContainText('effective number of tests ' + r.m);
    }
  }
  await page.locator('#comb-adjust').selectOption('generalized');
  for (const side of ['2', '1']) {
    await page.locator('#comb-side').selectOption(side);
    await run(page).click();
    await expect(page.locator('#comb-poolr-body tr')).toHaveCount(3);
    for (const fun of ['fisher', 'stouffer', 'invchisq']) {
      const r = ref.poolr.find((x) => x.set === c.id && x.fun === fun && x.adjust === 'generalized' && x.side === Number(side));
      const d = rel(await value(page, 'poolr-' + fun, 'p'), r.p);
      expect(d, `generalized ${fun} side ${side}`).toBeLessThan(2e-2);   // poolr reads covariances from a 4-decimal table
    }
  }
  await expect(page.locator('#comb-rcall')).toContainText('adjust = "generalized", R = R, side = 1');
  await expect(page.locator('#comb-used')).toContainText('one-sided test statistics');
});

test('Edgington sum of p stays a probability where R prints a huge negative number; equal p-values give no answer for the mean of z', async ({ page }) => {
  const s = set('high60'), r = metap('high60', 'sump');
  expect(r.p).toBeLessThan(-1e6);   // what R 4.5.1 / metap 1.14 printed
  await page.locator('#comb-data').fill(s.p.map(r17).join('\n'));
  await run(page).click();
  const p = await value(page, 'sump', 'p');
  expect(p).toBeGreaterThan(0.999); expect(p).toBeLessThanOrEqual(1);
  expect(Math.abs(p - metap('high60', 'sump_other').p)).toBeLessThan(1e-9);   // R from the other tail, where its series is short
  await expect(cell(page, 'sump', 'note')).toContainText('This value is exact');
  await page.locator('#comb-data').fill('0.03\n0.03\n0.03\n0.03');
  await run(page).click();
  await expect(cell(page, 'meanz', 'p')).toHaveText('no answer');
  await expect(cell(page, 'meanz', 'note')).toContainText('divides by zero');
  expect(await value(page, 'sumlog', 'p')).toBeGreaterThan(0);
});

test('two-sided p-values with directions are converted as two2one(); bad input is refused with the reason; CSV matches the table', async ({ page }) => {
  await page.locator('#comb-data').fill('p sign\n0.04 +\n0.20 -\n0.01 +\n0.60 +');
  await run(page).click();
  await expect(page.locator('#comb-status')).toHaveText('Refused: a direction column is only used with two-sided p-values: choose "Two-sided" or remove the column.');
  await expect(page.locator('#comb-out')).toBeHidden();
  await page.locator('#comb-sided').selectOption('two');
  await run(page).click();
  const expected = await page.evaluate(() => AlmCombineP.sumlog([0.02, 0.9, 0.005, 0.3]).p);
  expect(await value(page, 'sumlog', 'p')).toBe(expected);
  await expect(page.locator('#comb-rcall')).toContainText('p <- two2one(p2, invert = c(FALSE, TRUE, FALSE, FALSE))');
  await expect(page.locator('#comb-metap-body tr')).toHaveCount(11);   // no weights, no df: no weighted Stouffer, Lancaster or inverse t
  const csv = await page.evaluate(() => AlmCombinePUI.csv());
  expect(csv.split('\n')[0]).toBe('package,method,r_function,adjust,statistic,statistic_name,df,p_value,k_used,note');
  expect(csv).toContain(`metap,"Fisher: sum of logs",sumlog,,`);
  expect(csv).toContain(String(expected));
  expect(csv).toContain('setting,p_values_entered_as,"two-sided"');
  const download = page.waitForEvent('download');
  await page.locator('#comb-csv').click();
  expect((await download).suggestedFilename()).toBe('combined-p-values.csv');
  for (const [text, message] of [
    ['0.04\n1.2\n0.3', 'Refused: p-value 2 (1.2) does not lie between 0 and 1.'],
    ['0.04\nabc\n0.3', 'Refused: line 2 ("abc"): "abc" is not a plain number.'],
    ['0.04', 'Refused: at least two p-values are needed (1 given).'],
    ['p size\n0.04 3\n0.2 4', 'Refused: the heading "size" is not known (use p, weight, df, sign).'],
    ['0.04 2\n0.3', 'Refused: line 2 ("0.3") has 1 values; the lines before it have 2.']]) {
    await page.locator('#comb-sided').selectOption('one');
    await page.locator('#comb-data').fill(text);
    await run(page).click();
    await expect(page.locator('#comb-status')).toHaveText(message);
    await expect(page.locator('#comb-csv')).toBeDisabled();
  }
  await page.locator('#comb-data').fill('0.04\n0.2\n0.3');
  await page.locator('#comb-adjust').selectOption('nyholt');
  await run(page).click();
  await expect(page.locator('#comb-status')).toHaveText('Refused: the adjustment "nyholt" needs the correlation matrix of the tests.');
  await page.locator('#comb-R').fill('1 0.5\n0.5 1');
  await run(page).click();
  await expect(page.locator('#comb-status')).toContainText('the correlation matrix must have 3 rows of 3 numbers');
});
