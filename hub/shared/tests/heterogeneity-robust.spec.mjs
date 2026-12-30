import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The "robust heterogeneity measures" panel of the heterogeneity page (Qr, Hr, Ir2, Qm, Hm, Im2 with tau2, p-values and
// bootstrap intervals): what a user sees equals the full-precision R solution of altmeta::metahet's equations
// (heterogeneity/validate/robust-het-reference.json), the frozen output never changes, and stale results are cleared.
const ref = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'heterogeneity', 'validate', 'robust-het-reference.json'), 'utf8'));
const nn = (x) => (x === 'NaN' || x === null ? NaN : x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : x);
const load = async (page, set) => {
  const s = ref.sets[set];
  await page.fill('#f-data', s.y.map((y, i) => `Trial ${i + 1}, ${y}, ${Math.sqrt(s.s2[i])}`).join('\n'));
  await page.click('#btn-run');
  await expect(page.locator('#stats-wrap .stat').first()).toBeVisible();
};
const cellOf = (page, key) => page.locator(`#rh-body td[data-key="${key}"]`);
const value = async (page, key, attr = 'data-value') => Number(await cellOf(page, key).getAttribute(attr));
const close = (a, b, tol, what) => expect(Math.abs(a - b), what).toBeLessThanOrEqual(tol * Math.max(1e-12, Math.abs(b)));
const KEYS = ['Q', 'tau2DL', 'H', 'I2', 'Qr', 'tau2r', 'Hr', 'Ir2', 'Qm', 'tau2m', 'Hm', 'Im2'];
const compute = async (page) => { await page.click('#rh-run'); await expect(page.locator('#rh-status')).toContainText('computed for', { timeout: 30000 }); };
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
  await page.goto('/heterogeneity/index.html');
});

test('keyboard user gets the twelve measures equal to R, p-values within simulation error; frozen output unchanged; R code and CSV offered', async ({ page }) => {
  await load(page, 'bcg');
  await expect(page.locator('#rh-body tr')).toHaveCount(0);
  await expect(page.locator('#rh-csv')).toBeDisabled();
  const before = await page.locator('#stats-wrap').innerHTML();
  const run = page.getByRole('button', { name: 'Compute robust heterogeneity measures', exact: true });
  await run.focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#rh-status')).toHaveText('Robust heterogeneity measures computed for 13 studies.', { timeout: 30000 });
  await expect(page.locator('#rh-body tr')).toHaveCount(3);
  const b = ref.base.find((q) => q.set === 'bcg');
  for (const k of KEYS) close(await value(page, k), b.exact[k], 1e-8, k);          // the entered SEs are squared again: 1e-9 at best
  // intervals from 10,000 resamples lie in the band of R's 20,000-resample bootstrap
  const boot = ref.boot.find((q) => q.set === 'bcg');
  for (const k of KEYS) {
    const lo = await value(page, k, 'data-lower'), hi = await value(page, k, 'data-upper'), lb = boot.lowerBand[k].map(nn), ub = boot.upperBand[k].map(nn);
    expect(lo >= lb[0] - 1e-9 && lo <= lb[1] + 1e-9, `${k} lower ${lo} in ${lb}`).toBe(true);
    expect(hi >= ub[0] - 1e-9 && hi <= ub[1] + 1e-9, `${k} upper ${hi} in ${ub}`).toBe(true);
  }
  await expect(page.locator('#rh-how')).toContainText('10,000 resamples of the studies');
  await expect(page.locator('#rh-how')).toContainText('100,000 simulations');
  await expect(cellOf(page, 'pQ')).toContainText('chi-square');
  for (const k of ['pQ', 'pQr', 'pQm']) expect(await value(page, k)).toBeLessThan(1e-4);
  expect(await page.locator('#stats-wrap').innerHTML()).toBe(before);
  await page.locator('#rh-out details summary').click();
  await expect(page.locator('#rh-rcall')).toContainText('metahet(y, s2, n.resam = 1000)');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#rh-csv')]);
  const text = readFileSync(await download.path(), 'utf8');
  expect(text.split('\n')[0]).toBe('measure,value,ci_lower,ci_upper,p_value,p_simulation_error,value_printed_by_altmeta');
  const row = text.split('\n').find((l) => l.startsWith('tau2m,')).split(',');
  close(Number(row[1]), b.exact.tau2m, 1e-8, 'csv tau2m'); close(Number(row[6]), b.altmeta.tau2m, 1e-6, 'csv altmeta tau2m');
});

test('p-values on moderately heterogeneous data agree with R\'s simulation; a different seed changes them only within simulation error', async ({ page }) => {
  await load(page, 'hackshaw1998');
  await compute(page);
  const o = ref.p.find((q) => q.set === 'hackshaw1998'), got = {};
  for (const k of ['pQ', 'pQr', 'pQm']) {
    got[k] = await value(page, k);
    const se = Math.sqrt(got[k] * (1 - got[k]) / 100000 + o[k] * (1 - o[k]) / o.B);
    expect(Math.abs(got[k] - o[k]) / se, `${k}: ${got[k]} vs ${o[k]}`).toBeLessThan(4);
  }
  expect(Math.abs(got.pQ - o.pQtheory)).toBeLessThan(0.005);
  await page.fill('#rh-seed', '99');
  await expect(page.locator('#rh-body tr')).toHaveCount(0);
  await compute(page);
  const again = await value(page, 'pQr');
  expect(again).not.toBe(got.pQr); expect(Math.abs(again - got.pQr)).toBeLessThan(0.008);
  await page.fill('#rh-seed', '0'); await page.click('#rh-run');
  await expect(page.locator('#rh-status')).toHaveText('The seed must be a whole number from 1 to 2147483646.');
});

test('six studies or fewer: intervals over all resamples equal R\'s enumeration at 95 and 90 percent, and the page says so', async ({ page }) => {
  await load(page, 'tiny5');
  await compute(page);
  const e = ref.enumerated.find((q) => q.set === 'tiny5');
  await expect(page.locator('#rh-how')).toHaveAttribute('data-exact', '1');
  await expect(page.locator('#rh-how')).toContainText('all 3,125 possible resamples of the 5 studies were evaluated');
  for (const k of KEYS) { close(await value(page, k, 'data-lower'), nn(e.q95[k][0]), 1e-7, `${k} lower`); close(await value(page, k, 'data-upper'), nn(e.q95[k][1]), 1e-7, `${k} upper`); }
  await page.selectOption('#rh-level', '0.9');
  await expect(page.locator('#rh-body tr')).toHaveCount(0);
  await compute(page);
  for (const k of KEYS) { close(await value(page, k, 'data-lower'), nn(e.q90[k][0]), 1e-7, `${k} lower 90`); close(await value(page, k, 'data-upper'), nn(e.q90[k][1]), 1e-7, `${k} upper 90`); }
});

test('effects on a small scale: the page gives the solution and says what altmeta would print instead', async ({ page }) => {
  await load(page, 'bcg.rd');
  await compute(page);
  const b = ref.base.find((q) => q.set === 'bcg.rd');
  close(await value(page, 'tau2m'), b.exact.tau2m, 1e-7, 'tau2m'); close(await value(page, 'tau2r'), b.exact.tau2r, 1e-7, 'tau2r'); close(await value(page, 'Qm'), b.exact.Qm, 1e-8, 'Qm');
  expect(b.altmeta.tau2m / b.exact.tau2m).toBeGreaterThan(2.5);
  await expect(page.locator('#rh-notes')).toBeVisible();
  await expect(page.locator('#rh-notes')).toContainText('altmeta\'s metahet() prints values that differ from the solution of its own equations by more than 1 in 1,000');
  await expect(page.locator('#rh-notes')).toContainText('τ²m 6.104e-5 (here 2.139e-5)');
  // equal weights and an even number of studies: every point between the two middle studies is a weighted median
  await load(page, 'equal.weights.even');
  await expect(page.locator('#rh-body tr')).toHaveCount(0);
  await compute(page);
  await expect(page.locator('#rh-notes')).toContainText('the midpoint is used');
  close(Number(await page.locator('#rh-how').getAttribute('data-median')), 0.35, 1e-12, 'median');
});

test('results are cleared when the data change or the analysis is stale; nothing is computed before an analysis', async ({ page }) => {
  await page.fill('#f-data', '');
  await page.click('#rh-run');
  await expect(page.locator('#rh-status')).toHaveText('Run the analysis first (at least 2 valid studies).');
  await load(page, 'tiny4');
  await compute(page);
  await expect(page.locator('#rh-body tr')).toHaveCount(3);
  await page.fill('#f-data', 'A, 0.1, 0.2\nB, 0.5, 0.2\nC, 0.3, 0.1');
  await expect(page.locator('#rh-body tr')).toHaveCount(0);
  await expect(page.locator('#rh-csv')).toBeDisabled();
  await page.click('#rh-run');
  await expect(page.locator('#rh-status')).toHaveText(/Run the analysis first|computed for 3 studies/, { timeout: 30000 });
  // the panel's controls are not saved with the page's inputs
  await page.fill('#rh-seed', '4321'); await page.locator('#rh-seed').dispatchEvent('change');
  await page.waitForTimeout(600); await page.reload();
  await expect(page.locator('#rh-seed')).toHaveValue('20261216');
});
