import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The "H and I2 from published summary values" panel of the heterogeneity page: what a user sees equals
// heterometa::higgins (heterogeneity/validate/het-convert-reference.json), bad input is refused with a reason,
// results clear when an input changes, and the page's own analysis is untouched.
const ref = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'heterogeneity', 'validate', 'het-convert-reference.json'), 'utf8'));
const nn = (x) => (x === 'NaN' || x === null ? NaN : x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : x);
const num = async (page, key, attr = 'data-value') => Number(await page.locator(`#hc-body td[data-key="${key}"]`).getAttribute(attr));
const close = (a, b, tol, what) => expect(Math.abs(a - b), what).toBeLessThanOrEqual(tol * Math.max(1e-300, Math.abs(b)));
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
  await page.goto('/heterogeneity/index.html');
  await expect(page.locator('#hc-run')).toBeVisible();
});

test('keyboard user converts a reported Q; values equal higgins(); R call and CSV offered; the analysis above is untouched', async ({ page }) => {
  await page.click('#btn-run');
  await expect(page.locator('#stats-wrap .stat').first()).toBeVisible();
  const before = await page.locator('#stats-wrap').innerHTML();
  await expect(page.locator('#hc-status')).toHaveText('Not calculated.');
  await expect(page.locator('#hc-csv')).toBeDisabled();
  await page.locator('#hc-run').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#hc-status')).toHaveText('Calculated from the reported Q for 13 studies.');
  const c = ref.calls.find((q) => q.args.Q === 152.233 && q.args.k === 13 && q.args.conflevel === 95);
  close(await num(page, 'H'), c.r.H, 1e-12, 'H'); close(await num(page, 'I2'), c.r.I2, 1e-12, 'I2'); close(await num(page, 'p'), c.own.p, 1e-10, 'p');
  close(await num(page, 'H.ci', 'data-lower'), c.r['H.ll'], 1e-12, 'H lower'); close(await num(page, 'H.ci', 'data-upper'), c.r['H.ul'], 1e-12, 'H upper');
  close(await num(page, 'I2.ci', 'data-lower'), c.r['I2.ll'], 1e-12, 'I2 lower'); close(await num(page, 'I2.ci', 'data-upper'), c.r['I2.ul'], 1e-12, 'I2 upper');
  await expect(page.locator('#hc-body td[data-key="I2"]')).toHaveText('92.12%');
  await expect(page.locator('#hc-notes')).toContainText('τ² cannot be recovered from these values');
  await page.locator('#hc-out details summary').click();
  await expect(page.locator('#hc-rcall')).toContainText('higgins(Q = 152.233, k = 13)');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#hc-csv')]);
  const text = readFileSync(await download.path(), 'utf8');
  expect(text.split('\n')[0]).toBe('quantity,value,ci_lower,ci_upper');
  const h = text.split('\n').find((l) => l.startsWith('H,')).split(',');
  close(Number(h[1]), c.r.H, 1e-12, 'csv H'); close(Number(h[3]), c.r['H.ul'], 1e-12, 'csv H upper');
  expect(await page.locator('#stats-wrap').innerHTML()).toBe(before);
});

test('from I² and from the p-value, at 90, 95 and 99 percent, for 2 to 200 studies: equal to higgins()', async ({ page }) => {
  // More than 60 conversions through the page, each compared with R: WebKit on the CI runner
  // needs more than the default 120 s for them.
  test.setTimeout(360000);
  const pick = ref.calls.filter((c, i) => !c.example && (c.args.I2 !== undefined || c.args.pval !== undefined) && i % 7 === 0);
  expect(pick.length).toBeGreaterThan(60);
  for (const c of pick) {
    await page.fill('#hc-k', String(c.args.k));
    await page.selectOption('#hc-kind', c.args.I2 !== undefined ? 'I2' : 'p');
    await page.fill('#hc-value', String(c.args.I2 !== undefined ? c.args.I2 : c.args.pval));
    await page.selectOption('#hc-level', String(c.args.conflevel / 100));
    await page.click('#hc-run');
    await expect(page.locator('#hc-status')).toContainText('Calculated');
    const what = JSON.stringify(c.args);
    close(await num(page, 'Q'), c.r.Q, 1e-10, what + ' Q'); close(await num(page, 'H'), c.r.H, 1e-10, what + ' H'); close(await num(page, 'I2'), c.r.I2, 1e-9, what + ' I2');
    if (c.r['H.ll'] === null) { await expect(page.locator('#hc-body td[data-key="H.ci"]')).toHaveText('not available'); continue; }
    close(await num(page, 'H.ci', 'data-lower'), nn(c.r['H.ll']), 1e-10, what + ' H lower'); close(await num(page, 'H.ci', 'data-upper'), nn(c.r['H.ul']), 1e-10, what + ' H upper');
    close(await num(page, 'I2.ci', 'data-upper'), nn(c.r['I2.ul']), 1e-9, what + ' I2 upper');
  }
});

test('I² is always percent: 0.5 means 0.5%, where higgins() reads 50%; the R call warns', async ({ page }) => {
  await page.fill('#hc-k', '10'); await page.selectOption('#hc-kind', 'I2'); await page.fill('#hc-value', '0.5');
  await page.click('#hc-run');
  close(await num(page, 'I2'), 0.005, 1e-12, 'I2');
  const r = ref.quirks.find((q) => q.args.I2 === 0.5 && q.args.k === 10);
  expect(Math.abs(r.r.I2 - 0.5)).toBeLessThan(1e-12);
  await page.locator('#hc-out details summary').click();
  await expect(page.locator('#hc-rcall')).toContainText('reads an I2 of 1 or less as a proportion');
  await page.fill('#hc-value', '0'); await page.click('#hc-run');
  await expect(page.locator('#hc-notes')).toContainText('only says that Q was at most 9');
});

test('results clear when an input changes; bad input is refused with a reason', async ({ page }) => {
  await page.click('#hc-run');
  await expect(page.locator('#hc-body tr')).toHaveCount(4);
  await page.fill('#hc-value', '150');
  await expect(page.locator('#hc-status')).toHaveText('Not calculated.');
  await expect(page.locator('#hc-body tr')).toHaveCount(0);
  await expect(page.locator('#hc-csv')).toBeDisabled();
  for (const [k, kind, value, message] of [['13', 'Q', '12,5', 'write decimals with a point'], ['13', 'Q', 'abc', 'is not a number'], ['1', 'Q', '5', 'whole number of at least 2'], ['7.5', 'Q', '5', 'whole number of at least 2'],
    ['13', 'I2', '100', 'infinite Q'], ['13', 'I2', '120', 'between 0 and 100 percent'], ['13', 'p', '0', 'infinite Q'], ['13', 'p', '1.2', 'above 0 and at most 1'], ['13', 'Q', '-3', '0 or more'], ['', 'Q', '5', 'is empty']]) {
    await page.fill('#hc-k', k); await page.selectOption('#hc-kind', kind); await page.fill('#hc-value', value); await page.click('#hc-run');
    await expect(page.locator('#hc-status')).toContainText('Not calculated: ');
    await expect(page.locator('#hc-status')).toContainText(message);
    await expect(page.locator('#hc-body tr')).toHaveCount(0);
  }
  // two studies and a small Q: no interval, and the page says why
  await page.fill('#hc-k', '2'); await page.selectOption('#hc-kind', 'Q'); await page.fill('#hc-value', '1.5'); await page.click('#hc-run');
  await expect(page.locator('#hc-body td[data-key="H.ci"]')).toHaveText('not available');
  await expect(page.locator('#hc-notes')).toContainText('no standard error');
  // the panel's inputs are not saved with the page's inputs
  await page.fill('#hc-k', '44'); await page.locator('#hc-k').dispatchEvent('change');
  await page.waitForTimeout(600); await page.reload();
  await expect(page.locator('#hc-k')).toHaveValue('13');
});
