import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The "Several cutoffs per study" panel on dta-sroc: what a user sees equals R (diagmeta 0.5-1 restarted at the minimum of
// lme4's REML criterion; dta-sroc/validate/cutoffs-reference.json, produced by cutoffs-reference.R), and the page's own
// results never change. unit/dta-cutoffs-r.test.mjs checks the engine on every reference setting.
const ref = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'dta-sroc', 'validate', 'cutoffs-reference.json'), 'utf8'));
const pick = (set, model, distr, equalvar) => ref.fits.find((f) => f.set === set && f.model === model && f.distr === distr && f.equalvar === equalvar && f.weights === 'invvar' && f.lambda === 0.5 && f.level === 0.95 && f.incr === 0.5);
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b));
test.beforeEach(async ({ page }) => {
  test.setTimeout(90000);   // several model fits per test; slow runners
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
  await page.goto('/dta-sroc/index.html');
});
const val = async (page, key) => Number(await page.locator(`#alm-cutpanel [data-key="${key}"]`).first().getAttribute('data-value'));
const loadExample = async (page, id) => { await page.selectOption('#dtacut-exsel', id); await page.locator('#dtacut-example').click(); };

test('keyboard user: the diagmeta help-page example equals R; plots, R code and downloads appear; results above untouched', async ({ page }) => {
  await expect(page.locator('#dtacut-status')).toHaveText('Not fitted for the current input.');
  await expect(page.locator('#dtacut-csv')).toBeDisabled(); await expect(page.locator('#dtacut-rdl')).toBeDisabled();
  const before = await page.locator('.preview-wrap').innerHTML();
  await loadExample(page, 'schneider.log');
  await expect(page.locator('#dtacut-log')).toBeChecked();
  await page.locator('#dtacut-cuts').fill('25, 50'); await page.locator('#dtacut-prev').fill('0.1');
  await page.locator('#dtacut-run').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#dtacut-plot-youden')).toBeVisible();
  const o = pick('schneider.log', 'CICS', 'logistic', false), c = o.converged;
  for (const [key, r] of [['alpha0', c.regr.alpha0], ['alpha1', c.regr.alpha1], ['beta0', c.regr.beta0], ['beta1', c.regr.beta1], ['aic', c.AIC], ['bic', c.BIC], ['sigma', c.sigma], ['auc', c.AUCSens], ['mean0', c.dist.mean0], ['sd1', c.dist.sd1]])
    expect(rel(await val(page, key), r), key).toBeLessThan(1e-6);
  expect(rel(await val(page, 'optcut'), Math.exp(o.exact.optcut))).toBeLessThan(1e-6);
  expect(rel(await val(page, 'optcut'), c.optcut)).toBeLessThan(1e-6);   // R's iteration agrees here
  expect(rel(await val(page, 'auc-exact'), o.exact.auc)).toBeLessThan(1e-6);
  // R gives no interval for the optimal cutoff with the logistic distribution; the page's comes from R's numerical derivative
  const ci = page.locator('[data-key="optcut-ci"]'), se = Math.sqrt(o.exact['var.optcut']), z = 1.959963984540054;
  expect(rel(Number(await ci.getAttribute('data-lower')), Math.exp(o.exact.optcut - z * se))).toBeLessThan(1e-5);
  expect(rel(Number(await ci.getAttribute('data-upper')), Math.exp(o.exact.optcut + z * se))).toBeLessThan(1e-5);
  await expect(page.locator('#dtacut-notes')).toContainText('gives no confidence interval for it with the logistic distribution');
  // diagstats(fit, c(25, 50), prevalence = 0.1)
  await expect(page.locator('#dtacut-stats tbody tr')).toHaveCount(2);
  expect(await val(page, 'st-cutoff-0')).toBe(25); expect(await val(page, 'st-cutoff-1')).toBe(50);
  for (const k of ['st-sens-0', 'st-spec-1', 'st-ppv-0', 'st-npv-1', 'st-pd-0']) { const v = await val(page, k); expect(v).toBeGreaterThan(0); expect(v).toBeLessThan(1); }
  const here = await page.evaluate(() => { const c = window.AlmCutoffs.last(); return { sens: c.stats[0].Sens, n: c.res.fit.rows.length, k: c.res.fit.k }; });
  expect(await val(page, 'st-sens-0')).toBe(here.sens); expect(here.n).toBe(150); expect(here.k).toBe(29);
  await expect(page.locator('#dtacut-plot-cdf .dtacut-pt0')).toHaveCount(150); await expect(page.locator('#dtacut-plot-cdf .dtacut-pt1')).toHaveCount(150);
  await expect(page.locator('#dtacut-curve-sroc')).toHaveCount(1); await expect(page.locator('#dtacut-optmark')).toHaveCount(1); await expect(page.locator('#dtacut-optline')).toHaveCount(1);
  await expect(page.locator('#dtacut-r')).toContainText('fit <- diagmeta(TP, FP, TN, FN, cutoff, studlab = study, data = dat,');
  await expect(page.locator('#dtacut-r')).toContainText('log.cutoff = TRUE, method.weights = "invvar", level = 0.95, incr = 0.5)');
  await expect(page.locator('#dtacut-r')).toContainText('diagstats(fit, c(25, 50), prevalence = 0.1)');
  expect(await page.locator('.preview-wrap').innerHTML()).toBe(before);
  let download = page.waitForEvent('download'); await page.locator('#dtacut-csv').click();
  let d = await download; expect(d.suggestedFilename()).toBe('dta-several-cutoffs.csv');
  const csv = readFileSync(await d.path(), 'utf8');
  expect(csv.startsWith('section,quantity,value,lower,upper\n')).toBe(true); expect(csv).toContain('optimal cutoff,"cutoff",' + (await val(page, 'optcut')) + ','); expect(csv).toContain('cutoff 25,"PPV",');
  download = page.waitForEvent('download'); await page.locator('#dtacut-rdl').click();
  d = await download; expect(d.suggestedFilename()).toBe('dta-several-cutoffs.R'); expect(readFileSync(await d.path(), 'utf8')).toContain('library(diagmeta)');
});

test('other models and the normal distribution equal R; the equal-variance interval differs from R\'s formula and says so', async ({ page }) => {
  await loadExample(page, 'simA');
  await expect(page.locator('#dtacut-log')).not.toBeChecked();
  for (const [model, distr, ev] of [['DIDS', 'normal', false], ['DI', 'logistic', true], ['CIDS', 'normal', true]]) {
    await page.selectOption('#dtacut-model', model); await page.selectOption('#dtacut-distr', distr); await page.locator('#dtacut-equalvar').setChecked(ev);
    await page.locator('#dtacut-run').click(); await expect(page.locator('#dtacut-plot-youden')).toBeVisible();
    const o = pick('simA', model, distr, ev), c = o.converged;
    for (const [key, r] of [['alpha0', c.regr.alpha0], ['alpha1', c.regr.alpha1], ['beta0', c.regr.beta0], ['beta1', c.regr.beta1], ['aic', c.AIC], ['auc', c.AUCSens]]) expect(rel(await val(page, key), r), model + ' ' + key).toBeLessThan(1e-5);
    expect(Math.abs(await val(page, 'remlcrit') - o.polish.value)).toBeLessThan(1e-6);
    expect(rel(await val(page, 'optcut'), o.exact.optcut), model).toBeLessThan(1e-5);
    const ci = page.locator('[data-key="optcut-ci"]'), se = Math.sqrt(o.exact['var.optcut']), z = 1.959963984540054;
    expect(rel(Number(await ci.getAttribute('data-upper')) - Number(await ci.getAttribute('data-lower')), 2 * z * se), model).toBeLessThan(1e-4);
    if (distr === 'normal' && ev) await expect(page.locator('#dtacut-notes')).toContainText('R\'s formula for the standard error of the optimal cutoff gives');
    if (distr === 'normal' && !ev) expect(rel(Number(await ci.getAttribute('data-upper')), c['upper.optcut'])).toBeLessThan(1e-5);
  }
});

test('changed input or option clears the result; refusals give a reason', async ({ page }) => {
  await loadExample(page, 'simA'); await page.locator('#dtacut-run').click();
  await expect(page.locator('#dtacut-plot-cdf')).toBeVisible();
  await page.selectOption('#dtacut-model', 'DI');
  await expect(page.locator('#dtacut-out')).toBeEmpty(); await expect(page.locator('#dtacut-csv')).toBeDisabled(); await expect(page.locator('#dtacut-status')).toHaveText('Not fitted for the current input.');
  await page.locator('#dtacut-run').click(); await expect(page.locator('#dtacut-plot-cdf')).toBeVisible();
  await page.locator('#dtacut-data').press('End'); await page.locator('#dtacut-data').type(' ');
  await expect(page.locator('#dtacut-out')).toBeEmpty();
  // smaller values indicate disease: fitted, but no summary, with the remedy
  const rev = ref.sets['simA.reversed'].rows.map((r) => r.join('; ')).join('\n');
  await page.locator('#dtacut-data').fill('study; cutoff; TP; FP; FN; TN\n' + rev); await page.selectOption('#dtacut-model', 'CICS'); await page.locator('#dtacut-run').click();
  await expect(page.locator('#dtacut-refused')).toContainText('multiply the values by -1'); await expect(page.locator('#dtacut-plot-cdf')).toHaveCount(0);
  for (const [fill, option, msg] of [['A, 10, 5, 3, 2, 20\nB, 10, 4, 2, 3, 21', null, 'same cutoff'], ['A, 10, 5, x, 2, 20', null, 'is not a number (FP)'], ['', null, 'No data'],
    ['A, 12,5, 4, 2, 3, 21\nA, 10, 5, 3, 2, 20', null, 'values']]) {
    await page.locator('#dtacut-data').fill(fill); await page.locator('#dtacut-run').click();
    await expect(page.locator('#dtacut-status')).toContainText('Not fitted: '); await expect(page.locator('#dtacut-status')).toContainText(msg); await expect(page.locator('#dtacut-status')).toHaveClass(/dtacut-refused/);
    await expect(page.locator('#dtacut-out')).toBeEmpty(); void option;
  }
  await loadExample(page, 'simA'); await page.locator('#dtacut-lambda').fill('1'); await page.locator('#dtacut-run').click();
  await expect(page.locator('#dtacut-status')).toContainText('lambda');
  await page.locator('#dtacut-lambda').fill('0.5'); await page.locator('#dtacut-log').check(); await page.locator('#dtacut-cuts').fill('-3'); await page.locator('#dtacut-run').click();
  await expect(page.locator('#dtacut-status')).toContainText('above 0');
});

test('panel controls are not saved by autosave, have accessible names, and the page keeps its width on a phone', async ({ page }) => {
  await loadExample(page, 'schneider.log'); await page.locator('#dtacut-lambda').fill('0.7'); await page.locator('#dtacut-run').click();
  await expect(page.locator('#dtacut-plot-cdf')).toBeVisible();
  await page.waitForTimeout(600);
  const keys = await page.evaluate(() => Object.keys(localStorage).map((k) => k + '=' + localStorage.getItem(k)).join('\n'));
  expect(keys).not.toContain('dtacut'); expect(keys).not.toContain('Arora');
  for (const name of ['Distribution of the marker', 'Study effects', 'Weights', 'Confidence level', 'Continuity increment', 'Prevalence (for predictive values)', 'Example'])
    await expect(page.locator('#alm-cutpanel').getByLabel(name, { exact: true })).toHaveCount(1);
  for (const id of ['dtacut-plot-cdf', 'dtacut-plot-sroc', 'dtacut-plot-youden']) { await expect(page.locator('#' + id)).toHaveAttribute('role', 'img'); await expect(page.locator('#' + id + ' title')).toHaveCount(1); }
  const wide = await page.evaluate(() => document.documentElement.scrollWidth);
  await page.setViewportSize({ width: 390, height: 800 });
  const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, panel: document.getElementById('alm-cutpanel').getBoundingClientRect().width }));
  expect(w.panel).toBeLessThanOrEqual(390); void wide;
  await page.locator('#dtacut-out').evaluate((n) => { n.innerHTML = ''; });
  const without = await page.evaluate(() => { document.getElementById('alm-cutpanel').style.display = 'none'; const v = document.documentElement.scrollWidth; document.getElementById('alm-cutpanel').style.display = ''; return v; });
  expect(w.doc).toBeLessThanOrEqual(Math.max(390, without));
});
