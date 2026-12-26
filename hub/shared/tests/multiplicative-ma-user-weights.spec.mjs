// multiplicative-ma "Weights of your own choosing" panel in a real browser: the numbers on the page against
// metafor (user-weights-reference.json), every example, stale results, refusals, CSV, R code, keyboard use,
// and that the page's own analysis is left alone.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const REF = JSON.parse(fs.readFileSync(path.join(here, '..', '..', '..', 'multiplicative-ma', 'validate', 'user-weights-reference.json'), 'utf8'));
const SETS = Object.fromEntries(REF.sets.map(s => [s.name, s]));
const open = async (page) => { await page.goto('/multiplicative-ma/index.html'); await page.waitForSelector('#alm-userw #uw-run'); };
const val = async (page, key) => Number(await page.locator(`#alm-userw [data-key="${key}"]`).first().getAttribute('data-value'));
const pair = async (page, key) => (await page.locator(`#alm-userw [data-key="${key}"]`).first().getAttribute('data-value')).split(',').map(Number);
const close = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const refFit = (set, scheme, method, t, level = 0.95) => REF.fits.find(f => f.set === set && f.scheme === scheme && f.method === method && f.test === t && f.level === level);
const boxText = (s) => ['label; yi; vi' + (s.ni ? '; ni' : '') + '; weight'].concat(s.yi.map((y, i) => [s.labels[i], y, s.vi[i]].concat(s.ni ? [s.ni[i]] : []).concat([s.cw[i]]).join('; '))).join('\n');

test('default example is IVhet on the BCG trials and equals metafor', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await open(page);
  await expect(page.locator('#uw-out')).toBeHidden();
  await expect(page.locator('#uw-csv')).toBeDisabled();
  await expect(page.locator('#uw-scheme')).toHaveValue('iv');
  await page.fill('#uw-data', boxText(SETS.bcg));
  await page.click('#uw-run');
  await expect(page.locator('#uw-table tbody tr')).toHaveCount(4);
  await expect(page.locator('#uw-table tbody tr').first()).toContainText('IVhet');
  const f = refFit('bcg', 'iv', 'DL', 'z'), h = REF.hs[f.h];
  expect(close(await val(page, 'uw.mu'), f.v[0])).toBe(true);
  expect(close(await val(page, 'uw.se'), f.v[1])).toBe(true);
  expect(close(await val(page, 'uw.stat'), f.v[2])).toBe(true);
  expect(close(await val(page, 'uw.p'), f.v[3])).toBe(true);
  const ci = await pair(page, 'uw.ci');
  expect(close(ci[0], f.v[4]) && close(ci[1], f.v[5])).toBe(true);
  expect(close(await val(page, 'uw.tau2'), h[0])).toBe(true);
  expect(close(await val(page, 'uw.I2'), h[1])).toBe(true);
  expect(close(await val(page, 'uw.Q'), h[3])).toBe(true);
  const pi = await pair(page, 'uw.pi');
  expect(close(pi[0], f.pi[0]) && close(pi[1], f.pi[1])).toBe(true);
  // IVhet keeps the common-effect estimate
  expect(close(await val(page, 'uw.mu'), await val(page, 'fe.mu'), 1e-12)).toBe(true);
  expect(await val(page, 'uw.se')).toBeGreaterThan(await val(page, 'fe.se'));
  // sandwich row and study weights against robust() and weights()
  const rob = REF.rob.find(o => o.set === 'bcg' && o.scheme === 'iv');
  expect(close(await val(page, 'rob.se'), rob.rob[0])).toBe(true);
  expect(close(await val(page, 'rob.p'), rob.rob[2])).toBe(true);
  await page.locator('#uw-out details').first().locator('summary').click();
  await expect(page.locator('#uw-studies tbody tr')).toHaveCount(13);
  for (const i of [0, 7, 12]) expect(close(await val(page, 'w.' + i), rob.weights[i])).toBe(true);
  expect(errors).toEqual([]);
});

test('sample-size, equal and own weights with other estimators and intervals equal metafor', async ({ page }) => {
  await open(page);
  const cases = [['dorn2007', 'custom', 'REML', 'knha', 0.95], ['molloy2014', 'n', 'PM', 't', 0.95], ['normand1999', 'unit', 'GENQ', 'z', 0.95],
                 ['bcg', 'n', 'DL', 'knha', 0.9], ['sim40', 'custom', 'DL', 'z', 0.99], ['homog', 'n', 'SJ', 'adhoc', 0.95], ['li2007', 'iv', 'FE', 'z', 0.95]];
  for (const [set, scheme, method, t, level] of cases) {
    await page.fill('#uw-data', boxText(SETS[set]));
    await page.selectOption('#uw-scheme', scheme);
    await page.selectOption('#uw-method', method);
    await page.selectOption('#uw-test', t);
    await page.selectOption('#uw-level', String(level));
    await page.click('#uw-run');
    await expect(page.locator('#uw-status')).toHaveText(`Pooled ${SETS[set].k} studies.`);
    const f = refFit(set, scheme, method, t, level), h = REF.hs[f.h], id = [set, scheme, method, t].join(' ');
    expect(close(await val(page, 'uw.mu'), f.v[0]), id).toBe(true);
    expect(close(await val(page, 'uw.se'), f.v[1], 1e-8), id).toBe(true);
    const ci = await pair(page, 'uw.ci');
    expect(close(ci[0], f.v[4], 1e-8) && close(ci[1], f.v[5], 1e-8), id).toBe(true);
    expect(close(await val(page, 'uw.p'), f.v[3], 1e-7), id).toBe(true);
    expect(close(await val(page, 'uw.tau2'), h[0], 1e-8), id).toBe(true);
    if (method === 'FE') await expect(page.locator('#alm-userw [data-key="uw.pi"]')).toHaveCount(0);
  }
});

test('every example loads, sets its weighting and computes', async ({ page }) => {
  await open(page);
  const names = await page.locator('#uw-example option').evaluateAll(os => os.map(o => o.value));
  expect(names).toEqual(['bcg', 'dorn2007', 'molloy2014']);
  const want = { bcg: 'iv', dorn2007: 'custom', molloy2014: 'n' };
  for (const n of names) {
    await page.selectOption('#uw-example', n);
    await expect(page.locator('#uw-scheme')).toHaveValue(want[n]);
    await expect(page.locator('#uw-out')).toBeHidden();
    await page.click('#uw-run');
    await expect(page.locator('#uw-status')).toHaveText(`Pooled ${SETS[n].k} studies.`);
    const f = refFit(n, want[n], 'DL', 'z');
    expect(close(await val(page, 'uw.mu'), f.v[0], 1e-4), n).toBe(true);   // the example shows 6 significant digits
    expect(Number.isFinite(await val(page, 'uw.keff'))).toBe(true);
  }
});

test('results are cleared when an input changes', async ({ page }) => {
  await open(page);
  for (const change of [
    () => page.selectOption('#uw-method', 'REML'), () => page.selectOption('#uw-scheme', 'unit'), () => page.selectOption('#uw-test', 'knha'),
    () => page.selectOption('#uw-level', '0.9'), () => page.locator('#uw-data').pressSequentially('\n')]) {
    await page.click('#uw-run');
    await expect(page.locator('#uw-out')).toBeVisible();
    await change();
    await expect(page.locator('#uw-out')).toBeHidden();
    await expect(page.locator('#uw-csv')).toBeDisabled();
    await expect(page.locator('#uw-status')).toContainText('Inputs changed');
    expect(await page.evaluate(() => window._almUserWeights())).toBeNull();
  }
});

test('bad lines are reported; impossible requests are refused with a reason', async ({ page }) => {
  await open(page);
  await page.fill('#uw-data', 'A, 0.1, 0.2\nB, 0,3, 0,25\nC, x, 0.2\nD, 0.5, 0.18\n');
  await page.click('#uw-run');
  await expect(page.locator('#uw-status')).toHaveText('Pooled 2 studies.');
  await expect(page.locator('#uw-notice')).toContainText('2 lines left out');
  await expect(page.locator('#uw-notice')).toContainText('decimal commas');
  await page.selectOption('#uw-scheme', 'n');
  await page.click('#uw-run');
  await expect(page.locator('#uw-notice')).toContainText('sample size');
  await expect(page.locator('#uw-out')).toBeHidden();
  await page.selectOption('#uw-scheme', 'custom');
  await page.click('#uw-run');
  await expect(page.locator('#uw-notice')).toContainText('Your own weights need');
  await page.fill('#uw-data', 'A, 0.1, 0.2\n');
  await page.selectOption('#uw-scheme', 'iv');
  await page.click('#uw-run');
  await expect(page.locator('#uw-notice')).toContainText('at least 2 studies');
  await page.fill('#uw-data', 'yi, yi, sei\n1, 2, 3\n');
  await page.click('#uw-run');
  await expect(page.locator('#uw-notice')).toContainText('twice');
  await page.fill('#uw-data', '');
  await page.click('#uw-run');
  await expect(page.locator('#uw-notice')).toContainText('No studies');
});

test('copy from the page box, keyboard use', async ({ page }) => {
  await open(page);
  await page.click('#uw-copy');
  await expect(page.locator('#uw-status')).toHaveText('Copied 8 studies.');
  await page.locator('#uw-run').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#uw-status')).toHaveText('Pooled 8 studies.');
  // same studies as the page's own table: the common-effect row must equal the page's fixed-effect estimate
  const fe = await val(page, 'fe.mu');
  const own = await page.evaluate(() => { const y = [0.10, 0.30, 0.50, 0.20, 0.90, 0.40, 1.10, 0.05], s = [0.20, 0.25, 0.18, 0.30, 0.22, 0.28, 0.35, 0.15]; let a = 0, b = 0; y.forEach((v, i) => { a += v / (s[i] * s[i]); b += 1 / (s[i] * s[i]); }); return a / b; });
  expect(close(fe, own, 1e-12)).toBe(true);
});

test('CSV and R code carry the analysis', async ({ page }) => {
  await open(page);
  await page.selectOption('#uw-example', 'dorn2007');
  await page.selectOption('#uw-method', 'REML');
  await page.selectOption('#uw-test', 'knha');
  await page.click('#uw-run');
  const mu = await val(page, 'uw.mu');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#uw-csv')]);
  expect(dl.suggestedFilename()).toBe('user-weights.csv');
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  expect(csv.split('\n')[1].startsWith('chosen weights (custom),' + mu + ',')).toBe(true);
  expect(csv.split('\n').filter(l => /^[^,]+ \d{4},/.test(l)).length).toBe(SETS.dorn2007.k);
  await page.locator('#uw-out details').nth(1).locator('summary').click();
  const code = await page.locator('#uw-rcode').textContent();
  expect(code).toContain('weights = a, method = "REML", test = "knha", level = 95');
  expect(code).toContain('library(metafor)');
  expect(code).toContain('control = list(tol = 1e-13');
});

test('the page keeps its own analysis and layout', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await open(page);
  const before = await page.locator('#out').innerHTML();
  expect(before.length).toBeGreaterThan(50);
  await page.click('#uw-run');
  await page.selectOption('#uw-method', 'REML');
  expect(await page.locator('#out').innerHTML()).toBe(before);
  // the panel follows main (after the page's own sections), and its controls have their own ids
  expect(await page.evaluate(() => document.querySelector('main').nextElementSibling === document.getElementById('alm-userw'))).toBe(true);
  expect(await page.locator('#btn-run').count()).toBe(1);
  await page.click('#btn-example');
  expect(await page.locator('#out tr').count()).toBeGreaterThan(1);
  expect(errors).toEqual([]);
});

test('phone width: the panel does not make the page wider than it already is', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  // Width of the page without the panel: the same page loaded with the panel's script held back.
  // (An earlier version hid and showed the section in place; on the CI WebKit run the click that
  // followed found the next section lying over the button.)
  await page.route('**/multiplicative-ma/user-weights-ui.js', (route) => route.abort());
  await page.goto('/multiplicative-ma/index.html'); await page.waitForSelector('#rcheck-panel');
  expect(await page.locator('#alm-userw').count()).toBe(0);
  const base = await page.evaluate(() => document.documentElement.scrollWidth);
  await page.unroute('**/multiplicative-ma/user-weights-ui.js');
  await open(page);
  // no other section may lie over the panel (on WebKit the R-check section once covered the run button)
  const over = await page.evaluate(() => { const a = document.getElementById('alm-userw').getBoundingClientRect();
    return [...document.querySelectorAll('main > *, footer')].map((e) => { const c = e.getBoundingClientRect(); const y = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top), x = Math.min(a.right, c.right) - Math.max(a.left, c.left);
      return x > 1 && y > 1 ? (e.id || e.tagName.toLowerCase()) + ' overlaps the panel by ' + Math.round(y) + ' px (panel ' + Math.round(a.top) + '-' + Math.round(a.bottom) + ', it ' + Math.round(c.top) + '-' + Math.round(c.bottom) + ', ' + getComputedStyle(e).position + ')' : null; }).filter(Boolean); });
  expect(over).toEqual([]);
  await page.click('#uw-run');
  await page.locator('#uw-out details').first().locator('summary').click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(Math.max(390, base));
});

test('axe: no violations in the panel', async ({ page }) => {
  let AxeBuilder;
  try { AxeBuilder = (await import('@axe-core/playwright')).default; } catch (e) { test.skip(true, 'axe-core is not installed here'); }
  await open(page);
  await page.click('#uw-run');
  const r = await new AxeBuilder({ page }).include('#alm-userw').analyze();
  expect(r.violations.map(v => v.id + ': ' + v.nodes.length)).toEqual([]);
});
