import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The "Lehmann model, crosshair and forest plots" panel on dta-sroc: what a user sees equals what R printed
// (mada 0.5.12; dta-sroc/validate/phm-reference.json, produced by phm-reference.R), and the page's own results never change.
const ref = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'dta-sroc', 'validate', 'phm-reference.json'), 'utf8'));
const tight = (set, hetero) => ref.phmx.find((r) => r.set === set && r.control === 'all' && r.hetero === hetero);
const madad = (set, method) => ref.madad.find((r) => r.set === set && r.control === 'all' && r.level === 0.95 && r.method === method);
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
  await page.goto('/dta-sroc/index.html');
});
const run = (page) => page.locator('#dtaphm-run');
const loadExample = async (page, name) => { await page.selectOption('#f-example', name); await page.locator('#btn-example').click(); };
const value = async (page, row) => Number(await page.locator(`#dtaphm-table tr[data-row="${row}"] td`).first().getAttribute('data-value'));

test('keyboard user fits the model to the page example: table, plots and R script appear; bivariate results untouched', async ({ page }) => {
  await expect(page.locator('#dtaphm-status')).toHaveText('Not fitted for the current input.');
  await expect(page.locator('#dtaphm-csv')).toBeDisabled();
  const before = await page.locator('.preview-wrap').innerHTML();
  await run(page).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#dtaphm-table tbody tr')).toHaveCount(4);
  const expected = await page.evaluate(() => {
    const S = window.__almResults().rows.map((s) => ({ TP: s.TP, FP: s.FP, FN: s.FN, TN: s.TN }));
    const m = window.AlmDtaPhm.phm(S, {}); return { theta: m.theta, auc: m.AUC, k: m.k };
  });
  expect(await value(page, 'theta')).toBe(expected.theta);
  expect(await value(page, 'auc')).toBe(expected.auc);
  await expect(page.locator('#dtaphm-status')).toHaveText(`Fitted the Lehmann model to ${expected.k} studies: θ = ${expected.theta.toFixed(4)}, AUC = ${expected.auc.toFixed(3)}.`);
  await expect(page.locator('#dtaphm-roc .dtaphm-point')).toHaveCount(expected.k);
  await expect(page.locator('#dtaphm-roc .dtaphm-curve')).toHaveCount(1);
  await expect(page.locator('#dtaphm-forest-svg .dtaphm-fpt')).toHaveCount(2 * expected.k);   // sensitivity and specificity
  await expect(page.locator('#dtaphm-r')).toContainText('fit <- phm(d, correction = 0.5, correction.control = "all", hetero = TRUE)');
  await expect(page.locator('#dtaphm-r')).toContainText('forest(dd, type = "sens"); forest(dd, type = "spec")');
  expect(await page.locator('.preview-wrap').innerHTML()).toBe(before);
  await expect(page.locator('#dtaphm-csv')).toBeEnabled();
  const download = page.waitForEvent('download');
  await page.locator('#dtaphm-csv').click();
  expect((await download).suggestedFilename()).toBe('dta-lehmann-model.csv');
  // changing an option clears the result
  await page.selectOption('#dtaphm-hetero', 'false');
  await expect(page.locator('#dtaphm-out')).toBeEmpty();
  await expect(page.locator('#dtaphm-csv')).toBeDisabled();
});

test('Dementia example equals R: theta, tau², AUC, intervals of the proportions; both models', async ({ page }) => {
  await loadExample(page, 'Dementia');
  await run(page).click();
  const het = tight('Dementia', true);
  await expect(page.locator('#dtaphm-table caption')).toContainText('33 studies, with heterogeneity; 0.5 added to every cell of 33 studies');
  expect(rel(await value(page, 'theta'), het.coef[0])).toBeLessThan(1e-8);
  expect(rel(await value(page, 'tau2'), het.coef[1])).toBeLessThan(1e-8);
  expect(rel(await value(page, 'auc'), het['sum0.95'].AUC)).toBeLessThan(1e-8);
  expect(rel(await value(page, 'pauc'), het['sum0.95'].pAUC)).toBeLessThan(1e-8);
  await expect(page.locator('#dtaphm-table tr[data-row="theta"] td').first()).toHaveText(het.coef[0].toFixed(4));
  await expect(page.locator('#dtaphm-fit')).toContainText(`χ² = ${het.chisq.toFixed(3)} on 31 degrees of freedom`);
  await expect(page.locator('#dtaphm-mada')).toContainText('R prints "df = 2" beside the goodness-of-fit test');
  // per-study Wilson limits of sensitivity as madad() prints them
  const d = madad('Dementia', 'wilson');
  const shown = await page.evaluate(() => window.AlmDtaPhm.last().descr.rows.map((r) => [r.sens, r.sensCI[0], r.sensCI[1], r.fprCI[0], r.fprCI[1]]));
  shown.forEach((row, i) => { expect(Math.abs(row[0] - d.sens[i])).toBeLessThan(1e-12); expect(Math.abs(row[1] - d.sensci[2 * i])).toBeLessThan(1e-12); expect(Math.abs(row[2] - d.sensci[2 * i + 1])).toBeLessThan(1e-12);
    expect(Math.abs(row[3] - d.fprci[2 * i])).toBeLessThan(1e-12); expect(Math.abs(row[4] - d.fprci[2 * i + 1])).toBeLessThan(1e-12); });
  await page.locator('#dtaphm-studies summary').click();
  await expect(page.locator('#dtaphm-studies')).toContainText(`χ² = ${d.sensTest[0].toFixed(3)}, df = 32`);
  await expect(page.locator('#dtaphm-studies')).toContainText(`Correlation of sensitivities and false positive rates: ${d.cor.toFixed(3)}`);
  // homogeneity model and Clopper-Pearson intervals
  await page.selectOption('#dtaphm-hetero', 'false'); await page.selectOption('#dtaphm-method', 'clopper-pearson');
  await run(page).click();
  const hom = tight('Dementia', false), cp = madad('Dementia', 'clopper-pearson');
  expect(rel(await value(page, 'theta'), hom.coef[0])).toBeLessThan(1e-9);
  await expect(page.locator('#dtaphm-table tbody tr')).toHaveCount(3);
  const lower = await page.evaluate(() => window.AlmDtaPhm.last().descr.rows.map((r) => r.specCI[0]));
  lower.forEach((v, i) => expect(Math.abs(v - cp.specci[2 * i])).toBeLessThan(1e-10));
  await expect(page.locator('#dtaphm-r')).toContainText('hetero = FALSE');
});

test('ratio forest plots, the extrapolated curve, and data where R\'s iteration never settles', async ({ page }) => {
  await loadExample(page, 'AuditC');
  await page.selectOption('#dtaphm-forest', 'DOR'); await page.locator('#dtaphm-extra').check();
  await run(page).click();
  await expect(page.locator('#dtaphm-forest-svg .dtaphm-fpt')).toHaveCount(14);
  await expect(page.locator('#dtaphm-forest-t')).toHaveText('Forest plot of DOR by study');
  const dor = madad('AuditC', 'wilson').DOR;
  const drawn = await page.locator('#dtaphm-forest-svg .dtaphm-fpt').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-value'))));
  drawn.forEach((v, i) => expect(rel(v, dor[i])).toBeLessThan(1e-12));
  await expect(page.locator('#dtaphm-r')).toContainText('forest(dd, type = "DOR", log = TRUE)');
  await expect(page.locator('#dtaphm-r')).toContainText('plot(fit, extrapolate = TRUE)');
  // the curve now spans the whole axis: its path starts at FPR 0
  const d = await page.locator('#dtaphm-roc .dtaphm-curve').getAttribute('d');
  expect(Number(d.slice(1).split(' ')[0])).toBeCloseTo(58, 1);
  // first six SAQ studies: mada::phm stops after 100 steps with a warning; the page gives the maximum-likelihood values
  const s = ref.data['SAQ.head'];
  await page.locator('#f-data').fill(s.TP.map((_, i) => `S${i + 1}, ${s.TP[i]}, ${s.FP[i]}, ${s.FN[i]}, ${s.TN[i]}`).join('\n'));
  await page.locator('#f-data').dispatchEvent('input');
  await page.selectOption('#dtaphm-forest', 'paired');
  await run(page).click();
  const opt = ref.opt.find((r) => r.set === 'SAQ.head' && r.control === 'all' && r.hetero);
  expect(ref.phm.find((r) => r.set === 'SAQ.head' && r.control === 'all' && r.hetero).warn).toContain('Reached maximum number of iterations!');
  expect(Math.abs(await value(page, 'theta') - opt.par[0])).toBeLessThan(1e-6);
  await expect(page.locator('#dtaphm-out .dtaphm-warn').first()).toContainText('iteration does not settle');
});

test('refusals name the reason', async ({ page }) => {
  await page.locator('#f-data').fill('A, 20, 3, 5, 40\nB, 30, 0, 6, 50\nC, 25, 4, 5, 45');
  await page.locator('#f-data').dispatchEvent('input');
  await page.selectOption('#dtaphm-control', 'none');
  await run(page).click();
  await expect(page.locator('#dtaphm-status')).toHaveText('Not fitted: Study 2 has no false positives, so log(false positive rate) is not defined. Use a continuity correction.');
  await expect(page.locator('#dtaphm-status')).toHaveClass(/dtaphm-refused/);
  await expect(page.locator('#dtaphm-csv')).toBeDisabled();
  await page.selectOption('#dtaphm-control', 'single');
  await run(page).click();
  await expect(page.locator('#dtaphm-table caption')).toContainText('0.5 added to every cell of 1 study');
  await page.locator('#f-data').fill('A, 20, 3, 5, 40\nB, 30, 2, 6, 50');
  await page.locator('#f-data').dispatchEvent('input');
  await run(page).click();
  await expect(page.locator('#dtaphm-status')).toContainText('needs at least 3 studies');
  await page.selectOption('#dtaphm-hetero', 'false');
  await run(page).click();
  await expect(page.locator('#dtaphm-status')).toContainText('Fitted the Lehmann model to 2 studies');
  await expect(page.locator('#dtaphm-out .dtaphm-warn').first()).toContainText('very few primary studies');
});
