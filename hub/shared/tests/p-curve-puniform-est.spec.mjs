// p-curve "p-uniform: all six estimators" panel in a real browser: the numbers on the page against the exact R
// solution and puniform 0.2.8 (puniform-est-reference.json), every example, stale results, refusals, CSV, R code,
// keyboard use, and that the page's own analysis is left alone.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const REF = JSON.parse(fs.readFileSync(path.join(here, '..', '..', '..', 'p-curve', 'validate', 'puniform-est-reference.json'), 'utf8'));
const open = async (page) => { await page.goto('/p-curve/index.html'); await page.waitForSelector('#alm-puest #pue-run'); };
const val = async (page, key) => Number(await page.locator(`#alm-puest [data-key="${key}"]`).first().getAttribute('data-value'));
const pair = async (page, key) => (await page.locator(`#alm-puest [data-key="${key}"]`).first().getAttribute('data-value')).split(',').map(Number);
const close = (a, b, tol = 1e-8) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const find = (set, side = 'right', alpha = 0.05) => REF.cases.find(c => c.set === set && c.side === side && c.alpha === alpha);
const boxText = (set) => ['label; yi; vi'].concat(REF.sets[set].y.map((y, i) => ['S' + (i + 1), y, REF.sets[set].v[i]].join('; '))).join('\n');

test('default example (McCall and Carriger 1993): all six estimators equal the exact R solution; puniform agrees to its tolerance', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await open(page);
  await expect(page.locator('#pue-out')).toBeHidden();
  await expect(page.locator('#pue-csv')).toBeDisabled();
  await expect(page.locator('#pue-example')).toHaveValue('mccall93');
  await page.click('#pue-run');
  await expect(page.locator('#pue-table tbody tr')).toHaveCount(7);
  const c = find('mccall93'), X = c.ex;
  for (const m of ['P', 'LNP', 'LN1MINP', 'ML']) {
    expect(close(await val(page, m + '.est'), X[m].est)).toBe(true);
    const ci = await pair(page, m + '.ci');
    // P: the page uses the exact Irwin-Hall critical value, R its table to 7 decimals
    expect(close(ci[0], X[m].lb, m === 'P' ? 1e-6 : 1e-8) && close(ci[1], X[m].ub, m === 'P' ? 1e-6 : 1e-8)).toBe(true);
    expect(Math.abs(await val(page, m + '.est') - c.pkg[m].est)).toBeLessThan(2e-4);
  }
  expect(close(await val(page, 'KS.est'), X.KS.est)).toBe(true);
  expect(close(await val(page, 'KS.stat'), X.KS.stat)).toBe(true);
  expect(close(await val(page, 'AD.est'), X.AD.est, 1e-6)).toBe(true);
  expect(close(await val(page, 'AD.stat'), X.AD.stat)).toBe(true);
  expect(close(await val(page, 'LNP.L0'), c.pkg.LNP['L.0']) && close(await val(page, 'LNP.p0'), c.pkg.LNP['pval.0'])).toBe(true);
  expect(close(await val(page, 'LN1MINP.Lpb'), c.pkg.LN1MINP['L.pb']) && close(await val(page, 'LN1MINP.ppb'), c.pkg.LN1MINP['pval.pb'])).toBe(true);
  expect(close(await val(page, 'ML.L0'), X.ML.L0) && close(await val(page, 'ML.Lpb'), X.ML.Lpb)).toBe(true);
  // method P: exact p in the table, puniform's normal approximation in the text
  expect(close(await val(page, 'P.p0n'), c.pkg.P['pval.0']) && close(await val(page, 'P.ppbn'), c.pkg.P['pval.pb'])).toBe(true);
  expect(Math.abs(await val(page, 'P.p0') - c.pkg.P['pval.0'])).toBeGreaterThan(1e-3);
  expect(close(await val(page, 'fe.est'), c.fe['est.fe']) && close(await val(page, 'fe.z'), c.fe['zval.fe'])).toBe(true);
  expect(await val(page, 'ksig')).toBe(c.ksig);
  await expect(page.locator('#pue-notes')).toContainText('1 of 12 studies is not statistically significant');
  await expect(page.locator('#pue-status')).toHaveText('Estimated from 11 significant studies.');
  expect(errors).toEqual([]);
});

test('other data, the left side and another significance level equal the exact R solution', async ({ page }) => {
  await open(page);
  for (const [set, side, alpha] of [['bcg', 'left', 0.05], ['base', 'right', 0.1], ['base', 'right', 0.01], ['simulated, k = 150', 'right', 0.05]]) {
    const c = find(set, side, alpha), sg = side === 'left' ? -1 : 1;
    await page.fill('#pue-data', boxText(set));
    await page.selectOption('#pue-side', side);
    await page.selectOption('#pue-alpha', String(alpha));
    await page.click('#pue-run');
    await expect(page.locator('#pue-out')).toBeVisible();
    expect(await val(page, 'ksig')).toBe(c.ksig);
    for (const m of ['LNP', 'LN1MINP', 'ML']) {
      expect(close(await val(page, m + '.est'), sg * c.ex[m].est), set + ' ' + m).toBe(true);
      const ci = await pair(page, m + '.ci'), lb = sg === 1 ? c.ex[m].lb : -c.ex[m].ub, ub = sg === 1 ? c.ex[m].ub : -c.ex[m].lb;
      expect(close(ci[0], lb) && close(ci[1], ub), set + ' ' + m + ' interval').toBe(true);
    }
    expect(close(await val(page, 'KS.est'), sg * c.ex.KS.est), set).toBe(true);
    expect(close(await val(page, 'P.est'), sg * c.ex.P.est), set).toBe(true);
  }
});

test('every example loads, sets its direction and computes', async ({ page }) => {
  await open(page);
  const names = await page.locator('#pue-example option').evaluateAll(o => o.map(x => x.value));
  expect(names.length).toBeGreaterThanOrEqual(4);
  for (const n of names) {
    await page.selectOption('#pue-example', n);
    await expect(page.locator('#pue-out')).toBeHidden();
    await page.click('#pue-run');
    await expect(page.locator('#pue-out')).toBeVisible();
    expect(Number.isFinite(await val(page, 'ML.est'))).toBe(true);
  }
  await page.selectOption('#pue-example', 'bcg');
  await expect(page.locator('#pue-side')).toHaveValue('left');
  await page.click('#pue-run');
  expect(await val(page, 'P.est')).toBeLessThan(0);
});

test('results are cleared when an input changes', async ({ page }) => {
  await open(page);
  await page.click('#pue-run');
  await expect(page.locator('#pue-out')).toBeVisible();
  await page.selectOption('#pue-alpha', '0.1');
  await expect(page.locator('#pue-out')).toBeHidden();
  await expect(page.locator('#pue-csv')).toBeDisabled();
  await expect(page.locator('#pue-status')).toContainText('Inputs changed');
  await page.click('#pue-run');
  await expect(page.locator('#pue-out')).toBeVisible();
  await page.locator('#pue-data').press('End'); await page.locator('#pue-data').type(' ');
  await expect(page.locator('#pue-out')).toBeHidden();
  await page.click('#pue-run');
  await page.selectOption('#pue-side', 'left');
  await expect(page.locator('#pue-out')).toBeHidden();
});

test('bad lines are reported; no significant study is refused with a reason', async ({ page }) => {
  await open(page);
  await page.fill('#pue-data', 'A, 0.5, 0.04\nB, x, 0.01\nC, 0,2, 0,01\nD, 0.9, -1\nE, 0.6, 0.05');
  await page.click('#pue-run');
  await expect(page.locator('#pue-notice')).toContainText('3 lines left out');
  await expect(page.locator('#pue-notice')).toContainText('decimal commas');
  await expect(page.locator('#pue-out')).toBeVisible();
  expect(await val(page, 'ksig')).toBe(2);
  await page.selectOption('#pue-side', 'left');
  await page.click('#pue-run');
  await expect(page.locator('#pue-notice')).toContainText('No study is statistically significant in the stated direction');
  await expect(page.locator('#pue-out')).toBeHidden();
  await expect(page.locator('#pue-status')).toHaveText('Not calculated.');
  await page.fill('#pue-data', 'nothing here');
  await page.click('#pue-run');
  await expect(page.locator('#pue-notice')).toContainText('No studies could be read');
  await page.fill('#pue-data', 'yi; vi; sei\n1; 2; 3');
  await page.click('#pue-run');
  await expect(page.locator('#pue-notice')).toContainText('both vi and sei');
});

test('studies that are only just significant: an estimate far away comes with a note', async ({ page }) => {
  await open(page);
  await page.fill('#pue-data', boxText('just significant'));
  await page.click('#pue-run');
  const c = find('just significant');
  expect(close(await val(page, 'P.est'), c.ex.P.est)).toBe(true);
  await expect(page.locator('#pue-notes')).toContainText('only just significant');
});

test('keyboard: Enter on the button computes; details open with the keyboard', async ({ page }) => {
  await open(page);
  await page.focus('#pue-run');
  await page.keyboard.press('Enter');
  await expect(page.locator('#pue-out')).toBeVisible();
  await page.locator('#pue-out details').first().locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#pue-studies table tbody tr')).toHaveCount(11);
  const q = await val(page, 'q.P.0');
  expect(q > 0 && q < 1).toBe(true);
});

test('CSV and R code carry the analysis', async ({ page }) => {
  await open(page);
  await page.click('#pue-run');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#pue-csv')]);
  expect(dl.suggestedFilename()).toBe('p-uniform-estimators.csv');
  const text = fs.readFileSync(await dl.path(), 'utf8'), lines = text.trim().split('\n');
  expect(lines[0].startsWith('method,estimate,ci_lb,ci_ub')).toBe(true);
  expect(close(Number(lines[1].split(',')[1]), await val(page, 'P.est'), 1e-15)).toBe(true);
  expect(text).toContain('significant_studies,11');
  await page.locator('#pue-out details').nth(1).locator('summary').click();
  const code = await page.locator('#pue-rcode').textContent();
  expect(code).toContain('library(puniform)');
  expect(code).toContain('puniform(yi = yi, vi = vi, side = "right", method = m)');
  expect(code).toContain(String(REF.sets.mccall93.y[0]));
});

test('the page keeps its own analysis and layout', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await open(page);
  await page.click('#btn-run');
  const before = await page.locator('#tests-body').innerHTML();
  expect(before.length).toBeGreaterThan(50);
  await page.click('#pue-run');
  await page.selectOption('#pue-alpha', '0.1');
  expect(await page.locator('#tests-body').innerHTML()).toBe(before);
  // the panel sits directly before the R cross-check panel and its controls have their own ids
  expect(await page.evaluate(() => document.getElementById('alm-puest').nextElementSibling.id)).toBe('rcheck-panel');
  expect(await page.locator('#btn-run').count()).toBe(1);
  expect(await page.locator('#src').inputValue()).not.toBe('');
  expect(errors).toEqual([]);
});

test('phone width: the panel does not make the page wider than it already is', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page);
  const base = await page.evaluate(() => { const s = document.getElementById('alm-puest'); s.style.display = 'none'; const w = document.documentElement.scrollWidth; s.style.display = ''; return w; });
  await page.click('#pue-run');
  await page.locator('#pue-out details').first().locator('summary').click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(Math.max(390, base));
});

test('axe: no violations in the panel', async ({ page }) => {
  let AxeBuilder;
  try { AxeBuilder = (await import('@axe-core/playwright')).default; } catch (e) { test.skip(true, 'axe-core is not installed here'); }
  await open(page);
  await page.click('#pue-run');
  const r = await new AxeBuilder({ page }).include('#alm-puest').analyze();
  expect(r.violations.map(v => v.id + ': ' + v.nodes.length)).toEqual([]);
});
