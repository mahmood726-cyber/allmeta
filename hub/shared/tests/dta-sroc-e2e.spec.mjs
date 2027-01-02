// dta-sroc end-to-end workflow suite: every control a user can touch, driven only by real events
// (typing, clicks, selects, keyboard, file choosers) in the served page, with every download read back
// and compared with what the page shows. No validation hook produces a result here; the two read-only
// things read back are what the user sees and the files the page downloads.
//
// Reference numbers are R 4.5.1 + mada 0.5.12 (bundled webR), pinned below with the call that made them:
//   fit <- reitsma(<dataset>, method = "reml" | "ml" | "mm" | "vc" | "fixed", correction.control = "all" | "single")
//   summary(fit)$coefficients[c("sensitivity", "false pos. rate"), c(1, 5, 6)];  AUC(fit);  AIC(fit)
//   mada:::calc_hsroc_coef(fit)                    (Theta, Lambda, beta, sigma2theta, sigma2alpha)
//   reitsma(smoking, formula = cbind(tsens, tfpr) ~ type)   (bivariate meta-regression)
//   Deeks: summary(lm(lnDOR ~ I(1/sqrt(ESS)), weights = ESS)), ESS = 4*n1*n0/(n1+n0), 0.5 added to the
//          cells of studies with a zero cell;  mslSROC(<dataset>) for Moses A1, B1.
// Values are rounded as the page displays them.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const PAGE = '/dta-sroc/index.html';
const GENERIC = ['Study A, 85, 10, 15, 140', 'Study B, 62, 12, 18, 108', 'Study C, 110, 25, 40, 200', 'Study D, 55, 6, 8, 90',
  'Study E, 130, 40, 30, 300', 'Study F, 92, 18, 25, 185', 'Study G, 74, 8, 12, 130'];
// reitsma(data.frame(TP, FP, FN, TN of GENERIC)): sens 0.8109 [0.7675, 0.8479], fpr 0.0900 [0.0709, 0.1137], AUC 0.9319, pAUC 0.7921
const GENERIC_SE = '0.811 [0.767, 0.848]', GENERIC_SP = '0.910 [0.886, 0.929]';

// summary(reitsma(d, method = m)) on the six mada datasets, default correction.control = "all".
const MADA = {
  AuditC: { k: 14,
    reml: { se: '0.891 [0.808, 0.941]', sp: '0.780 [0.715, 0.833]', auc: '0.887 (0.861)', aic: '-53.13' },
    ml: { se: '0.889 [0.810, 0.937]', sp: '0.779 [0.718, 0.831]', auc: '0.886 (0.860)', aic: '-56.15' },
    deeksP: '0.031', moses: ['3.179', '0.502'], rho: '0.732' },
  Dementia: { k: 33,
    reml: { se: '0.789 [0.735, 0.834]', sp: '0.886 [0.848, 0.916]', auc: '0.904 (0.843)', aic: '-112.41' },
    ml: { se: '0.788 [0.736, 0.833]', sp: '0.886 [0.848, 0.915]', auc: '0.904 (0.843)', aic: '-116.38' },
    deeksP: '0.975', moses: ['3.640', '-0.116'], rho: '0.493' },
  IAQ: { k: 20,
    reml: { se: '0.953 [0.926, 0.970]', sp: '0.924 [0.866, 0.959]', auc: '0.974 (0.968)', aic: '-113.58' },
    ml: { se: '0.952 [0.927, 0.969]', sp: '0.924 [0.868, 0.958]', auc: '0.974 (0.968)', aic: '-115.37' },
    deeksP: '0.223', moses: ['5.914', '-0.112'], rho: '0.617' },
  SAQ: { k: 31,
    reml: { se: '0.884 [0.815, 0.929]', sp: '0.913 [0.889, 0.932]', auc: '0.952 (0.876)', aic: '-136.86' },
    ml: { se: '0.884 [0.816, 0.929]', sp: '0.913 [0.889, 0.932]', auc: '0.951 (0.875)', aic: '-139.99' },
    deeksP: '0.670', moses: ['4.692', '0.407'], rho: '0.541' },
  skin_tests: { k: 10,
    reml: { se: '0.259 [0.119, 0.475]', sp: '0.970 [0.924, 0.989]', auc: '0.810 (0.635)', aic: '-35.58' },
    ml: { se: '0.258 [0.124, 0.460]', sp: '0.970 [0.927, 0.988]', auc: '0.802 (0.624)', aic: '-34.96' },
    deeksP: '0.100', moses: ['2.794', '0.049'], rho: '0.309' },
  smoking: { k: 51,
    reml: { se: '0.920 [0.885, 0.945]', sp: '0.917 [0.893, 0.937]', auc: '0.965 (0.954)', aic: '-238.99' },
    ml: { se: '0.920 [0.885, 0.945]', sp: '0.917 [0.893, 0.936]', auc: '0.965 (0.954)', aic: '-242.51' },
    deeksP: '0.002', moses: ['5.056', '0.208'], rho: '0.526' },
};

async function open(page) {
  await page.goto(PAGE);
  await expect(page.locator('#alm-export-mount button[data-action=json]')).toBeVisible();
  await expect(page.locator('#plus-fit')).toBeVisible();
}
async function loadExample(page, key) {
  await page.locator('#f-example').selectOption(key);
  await page.locator('#btn-example').click();
}
const card = (page, label) => page.locator('#stats-wrap .stat').filter({ has: page.locator('.k', { hasText: new RegExp('^' + label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }) }).locator('.v');
const notes = (page) => page.locator('#warn-banner');
const hsroc = (page) => page.locator('#stats-wrap table.coef').first();
async function download(page, locator) {
  const [d] = await Promise.all([page.waitForEvent('download'), locator.click()]);
  return { name: d.suggestedFilename(), buf: readFileSync(await d.path()) };
}
const mainBar = (page) => page.locator('#alm-export-mount');
const plotButton = (page, name) => page.getByRole('button', { name: 'Download ' + name + ' plot' });

test.describe.configure({ timeout: 120_000 });

test('six mada example datasets: REML and ML give the mada numbers (Se, Sp, AUC, AIC, Deeks, Moses, Spearman)', async ({ page }) => {
  await open(page);
  for (const [key, ref] of Object.entries(MADA)) {
    await loadExample(page, key);
    for (const [m, lab] of [['reml', 'REML'], ['ml', 'ML']]) {
      await page.locator('#f-method').selectOption(m);
      await expect(card(page, 'k'), key).toHaveText(String(ref.k));
      await expect(card(page, `Summary Se (${lab})`), key + ' ' + m).toHaveText(ref[m].se);
      await expect(card(page, `Summary Sp (${lab})`), key + ' ' + m).toHaveText(ref[m].sp);
      await expect(card(page, 'AUC (partial AUC)'), key + ' ' + m).toHaveText(ref[m].auc);
      await expect(card(page, 'AIC'), key + ' ' + m).toHaveText(ref[m].aic);
    }
    await expect(card(page, "Deeks' test p"), key).toContainText(ref.deeksP);
    await expect(card(page, 'Moses α (intercept)'), key).toHaveText(ref.moses[0]);
    await expect(card(page, 'Moses β (slope)'), key).toHaveText(ref.moses[1]);
    await expect(card(page, 'Spearman ρ (threshold)'), key).toContainText(ref.rho);
    await expect(page.locator('#svg-host svg circle'), key).toHaveCount(ref.k);
    await expect(page.locator('#deeks-host svg circle'), key).toHaveCount(ref.k);
    await page.locator('#f-method').selectOption('reml');
  }
});

test('HSROC parameters and between-study covariance equal mada:::calc_hsroc_coef and fit$Psi', async ({ page }) => {
  await open(page);
  await loadExample(page, 'AuditC');
  // reitsma(AuditC): Psi 1.37958, 0.40721, cor 0.854; Theta -0.08338, Lambda 3.26213, beta -0.61011, s2theta 0.69491, s2alpha 0.21845; logLik 31.564
  for (const cell of ['1.3796', '0.4072', '0.854', '3.2621', '-0.0834', '-0.6101', '0.6949 / 0.2184', '31.56']) await expect(hsroc(page)).toContainText(cell);
  await page.locator('#f-method').selectOption('ml');
  // method = "ml": Psi 1.22384, 0.37488; Theta -0.07616, Lambda 3.24158, beta -0.59157, s2theta 0.63029, s2alpha 0.18822; logLik 33.073
  for (const cell of ['1.2238', '0.3749', '3.2416', '-0.0762', '-0.5916', '0.6303 / 0.1882', '33.07']) await expect(hsroc(page)).toContainText(cell);
  await loadExample(page, 'skin_tests');
  await page.locator('#f-method').selectOption('reml');
  // reitsma(skin_tests): Psi 1.72656, 2.18273; AUC 0.80953 (the sister app showed 0.539 here)
  for (const cell of ['1.7266', '2.1827', '0.398']) await expect(hsroc(page)).toContainText(cell);
  await expect(card(page, 'AUC (partial AUC)')).toHaveText('0.810 (0.635)');
});

test('estimators: method of moments, variance components and fixed effect are labelled and match mada', async ({ page }) => {
  await open(page);
  await loadExample(page, 'AuditC');
  await page.locator('#f-method').selectOption('mm');
  // reitsma(AuditC, method = "mm"): sens 0.82751 [0.73320, 0.89333], fpr 0.22089 [0.13186, 0.34607]; Lambda 2.85881
  await expect(card(page, 'Summary Se (method of moments)')).toHaveText('0.828 [0.733, 0.893]');
  await expect(card(page, 'Summary Sp (method of moments)')).toHaveText('0.779 [0.654, 0.868]');
  await expect(hsroc(page)).toContainText('2.8588');
  await expect(notes(page)).toContainText('not positive definite and was truncated');
  await expect(card(page, 'AIC')).toHaveCount(0); // no likelihood for the moment estimators, as in mada
  await page.locator('#f-method').selectOption('vc');
  // method = "vc": sens 0.90632 [0.79324, 0.96063], fpr 0.21985 [0.16446, 0.28747]; Lambda 3.43870
  await expect(card(page, 'Summary Se (variance components)')).toHaveText('0.906 [0.793, 0.961]');
  await expect(card(page, 'Summary Sp (variance components)')).toHaveText('0.780 [0.713, 0.836]');
  await expect(hsroc(page)).toContainText('3.4387');
  await page.locator('#f-method').selectOption('fixed');
  // method = "fixed": plogis(coef +- qnorm(.975) * se) = sens 0.79556 [0.77087, 0.81822], fpr 0.33587 [0.32794, 0.34389]; AIC 1937.231
  await expect(card(page, 'Summary Se (fixed effect)')).toHaveText('0.796 [0.771, 0.818]');
  await expect(card(page, 'Summary Sp (fixed effect)')).toHaveText('0.664 [0.656, 0.672]');
  await expect(card(page, 'AIC')).toHaveText('1937.23');
  await expect(card(page, 'AUC (partial AUC)')).toHaveCount(0);
  await expect(page.locator('#stats-wrap table.coef')).toHaveCount(0);
  await expect(notes(page)).toContainText('Fixed-effect model: no between-study variance, so no SROC curve');
  // the plot legend must not list a curve that is not drawn
  await expect(page.locator('#svg-host svg polyline')).toHaveCount(1); // Moses only
  await expect(page.locator('#svg-host svg')).not.toContainText('Bivariate SROC');
  await expect(page.locator('#svg-host svg')).toContainText('No bivariate SROC (fixed effect)');
  await page.locator('#f-method').selectOption('reml');
  await expect(page.locator('#svg-host svg')).toContainText('Bivariate SROC');
  await expect(page.locator('#svg-host svg polyline')).toHaveCount(2);
});

test('continuity correction: all / single follow mada; none refuses a zero cell, blocks exports and says why Deeks is missing', async ({ page }) => {
  await open(page);
  await loadExample(page, 'AuditC');
  await expect(notes(page)).toContainText('2 studies have a zero cell, so 0.5 was added to every cell of every study');
  await page.locator('#f-cc').selectOption('single');
  // reitsma(AuditC, correction.control = "single"): sens 0.89912 [0.81426, 0.94770], fpr 0.21969 [0.16649, 0.28410], AUC 0.88796 / 0.86497, AIC -53.772
  await expect(card(page, 'Summary Se (REML)')).toHaveText('0.899 [0.814, 0.948]');
  await expect(card(page, 'Summary Sp (REML)')).toHaveText('0.780 [0.716, 0.834]');
  await expect(card(page, 'AUC (partial AUC)')).toHaveText('0.888 (0.865)');
  await expect(card(page, 'AIC')).toHaveText('-53.77');
  await expect(notes(page)).toContainText('0.5 was added to the cells of those studies only');
  await page.locator('#f-cc').selectOption('none');
  // reitsma(AuditC, correction.control = "none") stops with an error in R as well
  await expect(notes(page)).toContainText('continuity correction is set to none');
  await expect(card(page, 'Summary Se (REML)')).toHaveCount(0);
  await expect(page.locator('#fagan-host svg')).toHaveCount(0);
  await expect(page.locator('#deeks-host')).toContainText('zero cell');
  await expect(page.locator('#deeks-host')).not.toContainText('effective sample sizes are constant');
  let downloads = 0;
  page.on('download', () => { downloads++; });
  await mainBar(page).locator('button[data-action=json]').click();
  await expect(page.locator('#analysis-status')).toHaveText('No valid results to export');
  await plotButton(page, 'SROC').click();
  await page.locator('#f-cc').selectOption('all');
  await expect(card(page, 'Summary Se (REML)')).toHaveText(MADA.AuditC.reml.se);
  expect(downloads).toBe(0);
});

test('meta-regression: smoking ~ type gives the mada coefficients; the export carries the same table', async ({ page }) => {
  await open(page);
  await loadExample(page, 'smoking');
  await expect(page.locator('#f-cov')).toHaveValue('last');
  const table = page.locator('#stats-wrap table.coef').nth(1);
  await expect(table.locator('caption')).toHaveText('Bivariate meta-regression (REML): coefficients on the logit scale');
  // reitsma(smoking, formula = cbind(tsens, tfpr) ~ type): tsens.(Intercept) 3.0826 (0.3100), tsens.typeSAQ -1.0730 (0.3982) p 0.00705,
  // tfpr.(Intercept) -2.4560 (0.2432), tfpr.typeSAQ 0.0685 (0.3072) p 0.82359
  const rows = table.locator('tbody tr');
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toHaveText(/logit sensitivity\s*\(Intercept\)\s*3\.083\s*0\.310\s*2\.475 to 3\.690\s*< 0\.0001/);
  await expect(rows.nth(1)).toHaveText(/logit sensitivity\s*covariate = SAQ\s*-1\.073\s*0\.398\s*-1\.854 to -0\.292\s*0\.0071/);
  await expect(rows.nth(2)).toHaveText(/logit FPR\s*\(Intercept\)\s*-2\.456\s*0\.243\s*-2\.933 to -1\.979\s*< 0\.0001/);
  await expect(rows.nth(3)).toHaveText(/logit FPR\s*covariate = SAQ\s*0\.068\s*0\.307\s*-0\.534 to 0\.671\s*0\.8236/);
  await page.locator('#f-method').selectOption('ml');
  await expect(table.locator('caption')).toContainText('(ML)');
  // method = "ml": tsens.typeSAQ -1.07281 (0.38949), logLik 130.9058
  await expect(rows.nth(1)).toContainText('-1.073');
  const j = JSON.parse((await download(page, mainBar(page).locator('button[data-action=json]'))).buf.toString('utf8'));
  expect(j.k).toBe(51);
  expect(j.meta_regression.method).toBe('ml');
  expect(j.meta_regression.coefficients.map(c => c.term)).toEqual(['(Intercept)', 'covariate = SAQ', '(Intercept)', 'covariate = SAQ']);
  expect(j.meta_regression.coefficients[1].estimate).toBeCloseTo(-1.072808596, 6);
  expect(j.meta_regression.coefficients[1].se).toBeCloseTo(0.38948555, 6);
  expect(j.meta_regression.logLik).toBeCloseTo(130.9058, 3);
  // the screen says p < 0.0001 for the intercepts: the export must not say p = 0
  for (const i of [0, 2]) { expect(j.meta_regression.coefficients[i].p).toBeGreaterThan(0); expect(j.meta_regression.coefficients[i].p).toBeLessThan(1e-4); }
  expect(j.rows.filter(r => r.covariate === 'IAQ')).toHaveLength(20);
  // turning the covariate off while the rows still hold it must not silently fit shifted columns
  await page.locator('#f-cov').selectOption('');
  await expect(notes(page)).toContainText('Analysis blocked');
  await expect(card(page, 'k')).toHaveCount(0);
  // too few studies per category and a single category are refused with the reason
  await page.locator('#f-cov').selectOption('last');
  await page.locator('#f-data').fill(GENERIC.map(l => l + ', x').join('\n'));
  await expect(notes(page)).toContainText('Meta-regression: the covariate has a single category');
  await expect(page.locator('#stats-wrap table.coef')).toHaveCount(1);
});

test('pasted data: tabs, header row, comments, CRLF, BOM and no-break spaces are read; other separators and non-counts are refused per row', async ({ page }) => {
  await open(page);
  const data = page.locator('#f-data');
  const variants = {
    tabs: GENERIC.map(l => l.replace(/, /g, '\t')).join('\n'),
    header: 'study, TP, FP, FN, TN\n' + GENERIC.join('\n'),
    'comment + lower-case header': '# pasted from a spreadsheet\nStudy,tp,fp,fn,tn\n' + GENERIC.join('\n'),
    'BOM + CRLF + blank lines': '﻿' + GENERIC.join('\r\n\r\n') + '\r\n',
    'no-break spaces': GENERIC.map(l => l.replace(/, /g, ', ')).join('\n'),
    'label with a comma and a year': GENERIC.map((l, i) => l.replace(/^Study (\w)/, 'Smith $1, 20' + (10 + i) + 'a')).join('\n'),
  };
  for (const [name, text] of Object.entries(variants)) {
    await data.fill('');
    await expect(card(page, 'k'), name).toHaveCount(0);
    await data.fill(text);
    await expect(card(page, 'k'), name).toHaveText('7');
    await expect(card(page, 'Summary Se (REML)'), name).toHaveText(GENERIC_SE);
    await expect(card(page, 'Summary Sp (REML)'), name).toHaveText(GENERIC_SP);
    await expect(notes(page), name).not.toContainText('Analysis blocked');
  }
  // Columns in R's mada order (TP, FN, FP, TN) under a heading row are read by heading, not by position: the same studies give the same
  // results as GENERIC, and the page says it rearranged them. (Before, the heading row was refused as a non-count; a table whose
  // headings are ignored would have swapped FP and FN silently, which is what this case guards against.)
  await data.fill('study, TP, FN, FP, TN\n' + GENERIC.map(l => { const f = l.split(', '); return [f[0], f[1], f[3], f[2], f[4]].join(', '); }).join('\n'));
  await expect(card(page, 'k'), 'mada order').toHaveText('7');
  await expect(card(page, 'Summary Se (REML)'), 'mada order').toHaveText(GENERIC_SE);
  await expect(card(page, 'Summary Sp (REML)'), 'mada order').toHaveText(GENERIC_SP);
  await expect(notes(page), 'mada order').toContainText('rearranged by heading');
  const refused = {
    semicolons: [GENERIC.map(l => l.replace(/, /g, ';')).join('\n'), 'Line 1 (Study A;85;10;15;140): missing TP, FP, FN, TN'],
    'decimal count': [['A, 85.5, 10, 15, 140'].concat(GENERIC.slice(1)).join('\n'), 'Line 1 (A): TP must be a non-negative whole-person count'],
    'unicode minus': [['A, −85, 10, 15, 140'].concat(GENERIC.slice(1)).join('\n'), 'Line 1 (A): TP must be a non-negative whole-person count'],
    'no diseased participants': [['A, 0, 10, 0, 140'].concat(GENERIC.slice(1)).join('\n'), 'Line 1 (A): TP + FN and FP + TN must both be positive'],
    'missing label': [['85, 10, 15, 140'].concat(GENERIC.slice(1)).join('\n'), 'Line 1 (85): missing TN'],
  };
  for (const [name, [text, message]] of Object.entries(refused)) {
    await data.fill(text);
    await expect(notes(page), name).toContainText('Analysis blocked: correct all study rows before fitting any model.');
    await expect(notes(page), name).toContainText(message);
    await expect(page.locator('#stats-wrap .stat'), name).toHaveCount(0);
    await expect(page.locator('#fagan-host svg'), name).toHaveCount(0);
  }
  await data.fill('<b>x</b>, 85, 10, 15, 140\n' + GENERIC.slice(1).join('\n'));
  await expect(card(page, 'k')).toHaveText('7');
  await expect(page.locator('#stats-wrap b, #warn-banner b')).toHaveCount(0);
});

test('thousands separators and extra numeric columns are not silently absorbed into the label', async ({ page }) => {
  await open(page);
  const data = page.locator('#f-data');
  // "1,200" splits into two columns: the page keeps its reading (label "Big, 1", TP 200) but must say so on the row
  await data.fill(['Big, 1,200, 30, 150, 400'].concat(GENERIC.slice(1)).join('\n'));
  await expect(card(page, 'k')).toHaveText('7');
  await expect(notes(page)).toContainText('Line 1 (Big, 1): the label ends in a number');
  await expect(notes(page)).toContainText('TP, FP, FN, TN = 200, 30, 150, 400');
  await expect(notes(page)).toContainText('thousands separator');
  // a numeric covariate column while "No covariate" is selected shifts every count one column to the left
  await data.fill(GENERIC.map((l, i) => l + ', ' + (2010 + i)).join('\n'));
  await expect(notes(page)).toContainText('Line 1 (Study A, 85): the label ends in a number');
  await expect(notes(page)).toContainText('TP, FP, FN, TN = 10, 15, 140, 2010');
  await expect(notes(page)).toContainText('4 more rows');
  const j = JSON.parse((await download(page, mainBar(page).locator('button[data-action=json]'))).buf.toString('utf8'));
  expect(j.warnings.join(' ')).toContain('the label ends in a number');
  // with the covariate switched on the same rows are read as intended and the note goes away
  await page.locator('#f-cov').selectOption('last');
  await expect(card(page, 'Summary Se (REML)')).toHaveText(GENERIC_SE);
  await expect(notes(page)).not.toContainText('the label ends in a number');
  // a decimal comma in the covariate shifts the columns too
  await data.fill(GENERIC.map((l, i) => l + ', ' + (i + 1) + ',5').join('\n'));
  await expect(notes(page)).toContainText('Line 1 (Study A, 85): the label ends in a number');
  await expect(notes(page)).toContainText('covariate = 10, 15, 140, 1, 5');
  // ordinary rows carry no such note
  await page.locator('#f-cov').selectOption('');
  await data.fill(GENERIC.join('\n'));
  await expect(notes(page)).not.toContainText('the label ends in a number');
});

test('repeated study labels are flagged; every row is still used', async ({ page }) => {
  await open(page);
  await page.locator('#f-data').fill(GENERIC.concat([GENERIC[0], 'Study C, 1, 2, 3, 4']).join('\n'));
  await expect(card(page, 'k')).toHaveText('9');
  await expect(notes(page)).toContainText('Lines 1 and 8 have the same label (Study A)');
  await expect(notes(page)).toContainText('Lines 3 and 9 have the same label (Study C)');
  await page.locator('#f-data').fill(GENERIC.join('\n'));
  await expect(notes(page)).not.toContainText('same label');
});

test('small k: 1 to 3 studies show no pooled estimate and say why; 4 studies fit', async ({ page }) => {
  await open(page);
  for (const k of [1, 2, 3]) {
    await page.locator('#f-data').fill(GENERIC.slice(0, k).join('\n'));
    await expect(card(page, 'k')).toHaveText(String(k));
    await expect(card(page, 'Summary Se (REML)')).toHaveCount(0);
    await expect(card(page, 'Mean Se')).toBeVisible();
    await expect(notes(page)).toContainText(`The bivariate model needs at least 4 studies with valid TP, FP, FN and TN counts (currently ${k}).`);
    await expect(page.locator('#fagan-host svg')).toHaveCount(0);
    await expect(page.locator('#deeks-host')).toContainText('at least 4');
    await expect(page.locator('#deeks-host')).not.toContainText('effective sample sizes are constant');
    await expect(page.locator('#svg-host svg circle')).toHaveCount(k);
    await mainBar(page).locator('button[data-action=csv]').click();
    await expect(page.locator('#analysis-status')).toHaveText('No valid results to export');
  }
  await page.locator('#f-data').fill(GENERIC.slice(0, 4).join('\n'));
  await expect(card(page, 'k')).toHaveText('4');
  await expect(card(page, 'Summary Se (REML)')).toBeVisible();
  await expect(notes(page)).toContainText('k = 4 — with fewer than about 10 studies');
  await page.locator('#f-data').fill('');
  await expect(page.locator('#stats-wrap')).toBeEmpty();
  await expect(page.locator('#svg-host')).toContainText('Enter at least 4 studies');
  // identical studies: the constant-ESS reason is the true one here
  await page.locator('#f-data').fill(Array.from({ length: 5 }, (_, i) => `S${i}, 50, 10, 10, 50`).join('\n'));
  await expect(page.locator('#deeks-host')).toContainText('effective sample sizes are constant');
  await expect(notes(page)).toContainText('Moses SROC unavailable');
});

test('CSV upload: columns are matched by header name, quoted labels kept, bad files refused whole and undoable', async ({ page }) => {
  await open(page);
  const input = page.locator('#alm-csv-mount input[type=file]');
  const upload = (name, text) => input.setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(text, 'utf8') });
  const body = 'A,80,12,20,88\nB,60,10,40,90\nC,70,18,30,82\nD,90,15,10,85\n';
  // reitsma(data.frame(TP = c(80,60,70,90), FP = c(12,10,18,15), FN = c(20,40,30,10), TN = c(88,90,82,85))): sens 0.76471 [0.60898, 0.87150], fpr 0.13976 [0.10765, 0.17952]
  await upload('good.csv', '﻿study,TP,FP,FN,TN\r\n' + body.replace(/\n/g, '\r\n'));
  await expect(card(page, 'k')).toHaveText('4');
  await expect(card(page, 'Summary Se (REML)')).toHaveText('0.765 [0.609, 0.872]');
  await expect(card(page, 'Summary Sp (REML)')).toHaveText('0.860 [0.820, 0.892]');
  // the same studies with the columns in R's order (TP, FN, FP, TN) give the same answer
  await upload('r-order.csv', 'study,TP,FN,FP,TN\nA,80,20,12,88\nB,60,40,10,90\nC,70,30,18,82\nD,90,10,15,85\n');
  await expect(page.locator('#f-data')).toHaveValue('A, 80, 12, 20, 88\nB, 60, 10, 40, 90\nC, 70, 18, 30, 82\nD, 90, 15, 10, 85');
  await expect(card(page, 'Summary Se (REML)')).toHaveText('0.765 [0.609, 0.872]');
  await upload('quoted.csv', 'study,TP,FP,FN,TN\n"Smith, J 2020",85,10,15,140\n' + body);
  await expect(card(page, 'k')).toHaveText('5');
  await expect(page.locator('#f-data')).toHaveValue(/^Smith, J 2020, 85, 10, 15, 140\n/);
  for (const [name, text, reason] of [
    ['thousands.csv', 'study,TP,FP,FN,TN\nBig,"1,200",12,20,88\n' + body, 'Row 1 (Big): TP must be a non-negative whole-person count'],
    ['semicolon.csv', ('study,TP,FP,FN,TN\n' + body).replace(/,/g, ';'), 'Use unique, exact study/TP/FP/FN/TN headers'],
    ['extra-column.csv', 'study,TP,FP,FN,TN,year\n' + body.replace(/\n/g, ',2020\n'), 'Use unique, exact study/TP/FP/FN/TN headers'],
    ['no-header.csv', body, 'Use unique, exact study/TP/FP/FN/TN headers'],
  ]) {
    await upload(name, text);
    await expect(notes(page), name).toContainText('CSV rejected: ' + reason);
    await expect(page.locator('#stats-wrap'), name).toBeEmpty();
    await page.locator('#alm-undo-mount [data-action=undo]').click();
    await expect(card(page, 'k'), name).toHaveText('5');
  }
  // the sample file the page offers can be uploaded back
  const sample = await download(page, page.locator('#alm-csv-mount [data-action=sample]'));
  expect(sample.buf.toString('utf8').trim()).toBe('study,TP,FP,FN,TN\nSmith 2024,80,12,20,88');
  await upload(sample.name, sample.buf.toString('utf8'));
  await expect(page.locator('#f-data')).toHaveValue('Smith 2024, 80, 12, 20, 88');
  // paste box of the same widget
  await page.locator('#alm-csv-mount textarea').fill('study,TP,FP,FN,TN\n' + body);
  await page.locator('#alm-csv-mount [data-action=parse-paste]').click();
  await expect(card(page, 'k')).toHaveText('4');
});

test('results exports (JSON, CSV, Markdown, both reports) carry the numbers, method, correction and k on screen, incl. Deeks and Fagan', async ({ page }) => {
  await open(page);
  await loadExample(page, 'AuditC');
  await page.locator('#f-method').selectOption('ml');
  await page.locator('#f-cc').selectOption('single');
  const seText = await card(page, 'Summary Se (ML)').textContent();
  const [se, seLo, seHi] = seText.match(/[\d.]+/g).map(Number);
  const [sp] = (await card(page, 'Summary Sp (ML)').textContent()).match(/[\d.]+/g).map(Number);
  const json = await download(page, mainBar(page).locator('button[data-action=json]'));
  expect(json.name).toBe('dta-sroc-results.json');
  const j = JSON.parse(json.buf.toString('utf8'));
  expect(j).toMatchObject({ k: 14, correction_control: 'single', bivariate: { method: 'ml', converged: true } });
  expect(j.bivariate.sens.toFixed(3)).toBe(se.toFixed(3));
  expect(j.bivariate.sens_ci.map(v => v.toFixed(3))).toEqual([seLo.toFixed(3), seHi.toFixed(3)]);
  expect(j.bivariate.spec.toFixed(3)).toBe(sp.toFixed(3));
  expect(j.bivariate.lr_pos.toFixed(2) + ' [' + j.bivariate.lr_pos_ci.map(v => v.toFixed(2)).join(', ') + ']').toBe(await card(page, 'LR+').textContent());
  expect(j.bivariate.lr_neg.toFixed(2) + ' [' + j.bivariate.lr_neg_ci.map(v => v.toFixed(2)).join(', ') + ']').toBe(await card(page, 'LR−').textContent());
  expect(j.bivariate.dor.toFixed(1)).toBe(await card(page, 'Diagnostic OR').textContent());
  expect(j.bivariate.auc.toFixed(3) + ' (' + j.bivariate.pauc.toFixed(3) + ')').toBe(await card(page, 'AUC (partial AUC)').textContent());
  expect(j.bivariate.AIC.toFixed(2)).toBe(await card(page, 'AIC').textContent());
  expect(j.alpha.toFixed(3)).toBe(await card(page, 'Moses α (intercept)').textContent());
  expect(j.beta.toFixed(3)).toBe(await card(page, 'Moses β (slope)').textContent());
  expect(await card(page, 'Spearman ρ (threshold)').textContent()).toContain(j.spearman_rho.toFixed(3));
  // reitsma(AuditC, method = "ml", correction.control = "single"): sens 0.89677, AUC 0.88757, pAUC 0.86385, AIC -56.6209
  expect(j.bivariate.sens).toBeCloseTo(0.8967659, 5);
  expect(j.bivariate.auc).toBeCloseTo(0.8875739, 5);
  expect(j.bivariate.AIC).toBeCloseTo(-56.62085, 4);
  for (const cell of [j.bivariate.hsroc.Lambda, j.bivariate.hsroc.Theta, j.bivariate.hsroc.beta, j.bivariate.Psi[0][0], j.bivariate.Psi[1][1]]) await expect(hsroc(page)).toContainText(cell.toFixed(4));
  expect(j.rows).toHaveLength(14);
  expect(j.rows.filter(r => r.corrected === 1).map(r => r.study)).toEqual(['Study 7', 'Study 8']);
  expect(j.rows[0]).toMatchObject({ study: 'Study 1', TP: 47, FP: 101, FN: 9, TN: 738 });
  // Deeks' test is on screen (card and funnel), so it must be in the export: lm(lnDOR ~ I(1/sqrt(ESS)), weights = ESS) on AuditC:
  // slope -57.32070 (SE 23.54166), t -2.434862, p 0.0314518, intercept 7.049902 (ESS from the observed counts, as meta::metabias(method.bias = "Deeks"))
  expect(j.deeks.slope).toBeCloseTo(-57.32070, 4);
  expect(j.deeks.intercept).toBeCloseTo(7.049902, 5);
  expect(j.deeks.t).toBeCloseTo(-2.434862, 5);
  expect(j.deeks.df).toBe(12);
  expect(j.deeks.p).toBeCloseTo(0.0314518, 6);
  expect(await card(page, "Deeks' test p").textContent()).toContain(j.deeks.p.toFixed(3));
  // Fagan: post-test probability = odds/(1+odds), odds = 0.25 * LR
  expect(j.fagan.pre_test).toBe(0.2);
  expect(j.fagan.post_test_positive).toBeCloseTo(0.25 * j.bivariate.lr_pos / (1 + 0.25 * j.bivariate.lr_pos), 5);
  await expect(page.locator('#fagan-host svg')).toContainText(`pre 20% → +test ${(j.fagan.post_test_positive * 100).toFixed(0)}%, −test ${(j.fagan.post_test_negative * 100).toFixed(0)}%`);

  const csv = (await download(page, mainBar(page).locator('button[data-action=csv]'))).buf.toString('utf8');
  for (const line of ['k,14', 'correction_control,single', 'bivariate.method,ml', 'bivariate.sens,' + j.bivariate.sens, 'bivariate.auc,' + j.bivariate.auc, 'deeks.p,' + j.deeks.p]) expect(csv).toContain(line);
  const md = (await download(page, mainBar(page).locator('button[data-action=md]'))).buf.toString('utf8');
  expect(md).toMatch(new RegExp('\\| bivariate\\.sens\\s*\\| ' + String(j.bivariate.sens).replace('.', '\\.')));
  for (const action of ['report-md', 'report-txt']) {
    const rep = (await download(page, mainBar(page).locator(`button[data-action=${action}]`))).buf.toString('utf8');
    expect(rep).toContain('DTA SROC Explorer');
    expect(rep).toContain('checked against mada 0.5.12 on all six of its example datasets');
    expect(rep).toMatch(/Release: v\d+\.\d+\.\d+/);
    expect(rep).toContain(String(j.bivariate.sens));
    expect(rep).toContain(String(j.bivariate.hsroc.Lambda));
    expect(rep).toContain(String(j.deeks.p));
    expect(rep).toMatch(/bivariate\.method\W+ml/);
    expect(rep).toMatch(/correction_control\W+single/);
  }
  // a later change of option is in the next export, not the previous run
  await page.locator('#f-method').selectOption('reml');
  const j2 = JSON.parse((await download(page, mainBar(page).locator('button[data-action=json]'))).buf.toString('utf8'));
  expect(j2.bivariate.method).toBe('reml');
  expect(j2.bivariate.sens.toFixed(3)).toBe('0.899');
});

test('plot downloads: SVG holds the plotted studies, title and labels; PNG, TIFF and PDF are real files', async ({ page }) => {
  await open(page);
  await loadExample(page, 'AuditC');
  await page.locator('#f-title').fill('AUDIT-C — alcohol <test> & more');
  await page.locator('#alm-plot-1-format').selectOption('svg');
  const sroc = await download(page, plotButton(page, 'SROC'));
  expect(sroc.name).toBe('dta-sroc-sroc.svg');
  const s = sroc.buf.toString('utf8');
  expect((s.match(/<circle/g) || []).length).toBe(14);
  expect(s).toContain('AUDIT-C — alcohol &lt;test&gt; &amp; more');
  for (const label of ['1 − Specificity (false-positive rate)', 'Sensitivity', 'Moses SROC', 'Bivariate SROC', '95% conf / pred (dashed)']) expect(s).toContain(label);
  expect((s.match(/<polygon/g) || []).length).toBe(2); // confidence + prediction regions
  expect((s.match(/<polyline/g) || []).length).toBe(2); // Moses + bivariate SROC
  const fagan = (await download(page, plotButton(page, 'Fagan'))).buf.toString('utf8');
  // AuditC REML: LR+ 4.04, LR- 0.14 -> post-test 50% and 3% from a 20% pre-test probability
  expect(fagan).toContain('pre 20% → +test 50%, −test 3%');
  expect(fagan).toContain('pre-test %');
  const deeks = (await download(page, plotButton(page, 'Deeks'))).buf.toString('utf8');
  expect((deeks.match(/<circle/g) || []).length).toBe(14);
  expect(deeks).toContain('Deeks p = 0.031');
  expect(deeks).toContain('ln(DOR)');
  // the funnel must carry its scale: lnDOR range and 1/sqrt(ESS) range of AuditC (0.5 added to studies 7 and 8)
  const j = JSON.parse((await download(page, mainBar(page).locator('button[data-action=json]'))).buf.toString('utf8'));
  const pts = j.rows.map(r => { const c = [r.TP, r.FP, r.FN, r.TN].some(v => v === 0) ? 0.5 : 0, tp = r.TP + c, fp = r.FP + c, fn = r.FN + c, tn = r.TN + c;
    return { x: Math.log(tp * tn / (fp * fn)), y: 1 / Math.sqrt(4 * (tp + fn) * (fp + tn) / (tp + fn + fp + tn)) }; });
  const texts = [...deeks.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(m => m[1]);
  expect(texts).toContain(Math.min(...pts.map(p => p.x)).toFixed(2));
  expect(texts).toContain(Math.max(...pts.map(p => p.x)).toFixed(2));
  expect(texts).toContain(Math.max(...pts.map(p => p.y)).toFixed(3));
  expect(texts).toContain('0');
  expect(texts.join(' ')).toContain('larger studies at the top');
  // the regression line stays inside the plotted lnDOR range
  const line = deeks.match(/<line[^>]*stroke-dasharray[^>]*>/)[0];
  const [x1, x2] = ['x1', 'x2'].map(a => Number(line.match(new RegExp(a + "=['\"]([-\\d.e]+)"))[1]));
  for (const v of [x1, x2]) { expect(v).toBeGreaterThanOrEqual(54 - 0.01); expect(v).toBeLessThanOrEqual(360 + 0.01); }

  await page.getByRole('button', { name: 'Select none' }).click();
  await page.locator('#alm-plot-mount input[type=checkbox][value=fagan]').check();
  const selected = await download(page, page.getByRole('button', { name: 'Download selected' }));
  expect(selected.name).toBe('dta-sroc-fagan.svg');
  await page.locator('#alm-plot-1-format').selectOption('png');
  const png = (await download(page, plotButton(page, 'SROC'))).buf;
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  expect(png.readUInt32BE(16)).toBeGreaterThan(1500); // 170 mm at 300 dpi
  await page.locator('#alm-plot-1-format').selectOption('tiff');
  const tiff = (await download(page, plotButton(page, 'Deeks'))).buf;
  expect(['II*\u0000', 'MM\u0000*']).toContain(tiff.subarray(0, 4).toString('latin1'));
  await page.locator('#alm-plot-1-format').selectOption('pdf');
  await page.locator('#alm-plot-1-physical-width').selectOption('85');
  const pdf = (await download(page, plotButton(page, 'Fagan'))).buf;
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
});

test('session: save, Reset, Undo, import restores every setting; a file that is not a session is refused with a message', async ({ page }) => {
  await open(page);
  await loadExample(page, 'skin_tests');
  await page.locator('#f-method').selectOption('ml');
  await page.locator('#f-cc').selectOption('single');
  await page.locator('#f-title').fill('Penicillin skin tests');
  const session = await download(page, page.locator('#btn-json'));
  expect(session.name).toBe('sroc-state.json');
  const st = JSON.parse(session.buf.toString('utf8'));
  expect(st).toMatchObject({ _schema: 'dta-sroc-v1', method: 'ml', cc: 'single', cov: '', title: 'Penicillin skin tests' });
  expect(st.data.split('\n')).toHaveLength(10);
  const results = await download(page, mainBar(page).locator('button[data-action=json]'));

  await page.locator('#btn-reset').click();
  await expect(page.locator('#f-data')).toHaveValue('');
  await expect(page.locator('#stats-wrap')).toBeEmpty();
  await expect(page.locator('#fagan-host svg')).toHaveCount(0);
  await page.locator('#alm-undo-mount [data-action=undo]').click();
  await expect(card(page, 'Summary Se (ML)')).toHaveText(MADA.skin_tests.ml.se);
  await page.locator('#btn-reset').click();
  await page.locator('#f-method').selectOption('reml');
  await page.locator('#f-cc').selectOption('all');

  const file = page.locator('#file-import');
  await file.setInputFiles({ name: session.name, mimeType: 'application/json', buffer: session.buf });
  await expect(page.locator('#f-method')).toHaveValue('ml');
  await expect(page.locator('#f-cc')).toHaveValue('single');
  await expect(page.locator('#f-title')).toHaveValue('Penicillin skin tests');
  await expect(card(page, 'k')).toHaveText('10');
  await expect(card(page, 'Summary Se (ML)')).toHaveText(MADA.skin_tests.ml.se);
  await expect(page.locator('#svg-host svg')).toContainText('Penicillin skin tests');

  // the results export is also "a JSON from this page": importing it must not be silently ignored
  const status = page.locator('#import-status');
  await file.setInputFiles({ name: results.name, mimeType: 'application/json', buffer: results.buf });
  await expect(status).toContainText('Import refused');
  await expect(status).toContainText('not an input session');
  await expect(card(page, 'Summary Se (ML)')).toHaveText(MADA.skin_tests.ml.se);
  // a session naming an estimator this page does not have must not leave a blank selector and a default fit
  await file.setInputFiles({ name: 'edited.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...st, method: 'hsroc' })) });
  await expect(status).toContainText('Import refused');
  await expect(status).toContainText('method');
  await expect(page.locator('#f-method')).toHaveValue('ml');
  await expect(card(page, 'Summary Se (ML)')).toHaveText(MADA.skin_tests.ml.se);
  await file.setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{"data": ') });
  await expect(status).toContainText('Import refused');
  await expect(card(page, 'k')).toHaveText('10');
  // a good import clears the refusal
  await file.setInputFiles({ name: session.name, mimeType: 'application/json', buffer: session.buf });
  await expect(status).toBeEmpty();
});

test('share link and reload: the address reopens the same data, options, title and numbers', async ({ page, context }) => {
  await open(page);
  await loadExample(page, 'IAQ');
  await page.locator('#f-method').selectOption('ml');
  await page.locator('#f-title').fill('IAQ — smoking (Šmíd ≥ 1)');
  await expect(card(page, 'Summary Se (ML)')).toHaveText(MADA.IAQ.ml.se);
  await expect.poll(() => page.url()).toContain('#');
  const link = page.url();
  const other = await context.newPage();
  // a second profile would have no saved state; clear this one so only the link can restore
  await other.goto(PAGE);
  await loadExample(other, 'AuditC');
  await other.evaluate(() => localStorage.clear());
  await other.goto(link);
  await expect(other.locator('#f-title')).toHaveValue('IAQ — smoking (Šmíd ≥ 1)');
  await expect(other.locator('#f-method')).toHaveValue('ml');
  await expect(card(other, 'k')).toHaveText('20');
  await expect(card(other, 'Summary Se (ML)')).toHaveText(MADA.IAQ.ml.se);
  await expect(card(other, 'AUC (partial AUC)')).toHaveText(MADA.IAQ.ml.auc);
  await other.reload();
  await expect(card(other, 'Summary Se (ML)')).toHaveText(MADA.IAQ.ml.se);
  await other.close();
  // a review too large for a link must not keep the previous analysis in the address bar
  await page.locator('#f-data').fill(Array.from({ length: 150 }, (_, i) => `Study ${i + 1}, ${60 + i % 30}, ${10 + i % 7}, ${15 + i % 11}, ${140 + i % 50}`).join('\n'));
  await expect(card(page, 'k')).toHaveText('150');
  await expect(page.locator('#link-status')).toContainText('too long for a share link');
  expect(page.url().replace(/^[^#]*#?/, '')).toBe('');
  await loadExample(page, 'IAQ');
  await expect(page.locator('#link-status')).toBeEmpty();
  expect(page.url()).toContain('#');
  // plain reload keeps the work (saved in the browser)
  await page.goto(PAGE);
  await expect(page.locator('#f-method')).toHaveValue('ml');
  await expect(card(page, 'Summary Se (ML)')).toHaveText(MADA.IAQ.ml.se);
});

// The screen shows the exported value rounded (a value that would show as zero keeps 2 significant figures); the export keeps full precision.
const rounded = (x, d, isP) => { const s = x.toFixed(d); return +s !== 0 ? s : (x === 0 || (!isP && Math.abs(x) < 1e-12) ? (0).toFixed(d) : x.toPrecision(2)); };
test('extras: load a reference configuration, fit, export; the JSON equals the screen (rounded) and changes clear old results', async ({ page }) => {
  await open(page);
  await page.locator('#plus-fit').click();
  await expect(page.locator('#plus-error')).toHaveText('Refused: load or enter data first');
  await expect(page.locator('#plus-export')).toBeDisabled();
  await page.locator('#plus-example').selectOption({ label: 'dat.kearon1998/year/reml/all' });
  await page.locator('#plus-load').click();
  await expect(page.locator('#plus-results [data-value=studies]')).toHaveText('30');
  await expect(page.locator('#plus-source')).toContainText('dat.kearon1998 / year');
  await expect(page.locator('#plus-results svg path[data-region]')).toHaveCount(2);
  const j = JSON.parse((await download(page, page.locator('#plus-export'))).buf.toString('utf8'));
  expect(j.studies).toBe(30);
  expect(j.input).toMatchObject({ method: 'reml', correction: 'all', at: 0, prevalence: 0.1 });
  expect(j.input.rows).toHaveLength(30);
  for (let i = 0; i < 4; i++) for (const k of ['estimate', 'se', 'p', 'lo', 'hi']) await expect(page.locator(`#plus-results [data-value="coefficients.${i}.${k}"]`)).toHaveText(rounded(j.coefficients[i][k], 4, k === 'p'));
  for (const k of ['sens', 'spec', 'positive', 'negative']) await expect(page.locator(`#plus-results [data-value="prediction.${k}"]`)).toHaveText(rounded(j.prediction[k], 3));
  // Bayes: P(D | +) = prev * sens / (prev * sens + (1 - prev) * (1 - spec))
  expect(j.prediction.positive).toBeCloseTo(0.1 * j.prediction.sens / (0.1 * j.prediction.sens + 0.9 * (1 - j.prediction.spec)), 12);
  // any change clears the previous fit until Fit extras is pressed again
  await page.locator('#plus-method').selectOption('ml');
  await expect(page.locator('#plus-results')).toBeEmpty();
  await expect(page.locator('#plus-export')).toBeDisabled();
  await page.locator('#plus-fit').click();
  await expect(page.locator('#plus-results [data-value="coefficients.0.estimate"]')).not.toHaveText(String(j.coefficients[0].estimate));
  await page.locator('#plus-prevalence').fill('1.5');
  await page.locator('#plus-fit').click();
  await expect(page.locator('#plus-error')).toHaveText('Prediction value must be finite and prevalence between zero and one');
  await expect(page.locator('#plus-results')).toBeEmpty();
  await page.locator('#plus-prevalence').fill('0.3');
  const rows = await page.locator('#plus-data').inputValue();
  await page.locator('#plus-data').fill('TP,FN,FP,TN,x\n' + rows);
  await page.locator('#plus-fit').click();
  await expect(page.locator('#plus-error')).toHaveText('Each row must contain TP,FN,FP,TN,x');
  await page.locator('#plus-data').fill(rows.replace(/\n/g, '\r\n') + '\r\n');
  await page.locator('#plus-fit').click();
  await expect(page.locator('#plus-results [data-value=studies]')).toHaveText('30');
});

test('published corpus replay from the page button: 855 of 855 stored mada checks pass', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Replay published corpus (stored references)' }).click();
  await expect(page.locator('#alm-validate')).toContainText('855/855 passed; 0 failed checks. Paper: 855 checks.', { timeout: 90_000 });
  await expect(page.locator('#alm-validate')).toContainText('R not executed');
});

test('keyboard only: the model controls are in tab order; Load example and Run analysis work with Enter', async ({ page }) => {
  await open(page);
  await page.locator('#f-data').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#btn-run')).toBeFocused();
  await page.locator('#f-example').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#f-method')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#f-cc')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#f-cov')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#f-title')).toBeFocused();
  await page.keyboard.type('Typed title');
  await expect(page.locator('#svg-host svg')).toContainText('Typed title');
  await page.locator('#f-data').fill('');
  await page.locator('#btn-example').focus();
  await page.keyboard.press('Enter');
  await expect(card(page, 'k')).toHaveText('7');
  await expect(card(page, 'Summary Se (REML)')).toHaveText(GENERIC_SE);
  await page.locator('#btn-run').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#analysis-status')).toBeVisible();
  await expect(page.locator('#analysis-status')).toHaveText(/^Diagnostic accuracy results for \d+ studies; /);
});

test('no page errors or uncaught exceptions while every control is used', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // console errors are collected in Chromium only: the other engines word their CSP notices differently
  if (test.info().project.name === 'chromium') page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors|Content Security Policy/i.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('dialog', d => { errors.push('dialog: ' + d.message()); d.dismiss(); });
  await open(page);
  for (const key of ['generic', 'AuditC', 'Dementia', 'IAQ', 'SAQ', 'skin_tests', 'smoking']) {
    await loadExample(page, key);
    for (const m of ['ml', 'mm', 'vc', 'fixed', 'reml']) await page.locator('#f-method').selectOption(m);
    for (const c of ['single', 'none', 'all']) await page.locator('#f-cc').selectOption(c);
  }
  await page.locator('#f-cov').selectOption('');
  await page.locator('#f-cov').selectOption('last');
  await page.locator('#f-title').fill('<i>t</i> & "q" — é');
  await page.locator('#f-data').fill('junk\n,,,,\nA, 1, 2\n−, x, y, z, w');
  await page.locator('#btn-run').click();
  for (const action of ['report-md', 'report-txt', 'json', 'csv', 'md']) await mainBar(page).locator(`button[data-action=${action}]`).click();
  await page.getByRole('button', { name: 'Select all' }).click();
  await page.getByRole('button', { name: 'Download selected' }).click();
  await page.locator('#f-cov').selectOption('');
  await page.locator('#f-data').fill('A, 0, 0, 5, 5\nB, 5, 5, 0, 0\nC, 99999999, 1, 1, 99999999\nD, 1, 1, 1, 1\nE, 3, 0, 0, 3');
  for (const m of ['ml', 'mm', 'vc', 'fixed', 'reml']) await page.locator('#f-method').selectOption(m);
  await page.locator('#btn-reset').click();
  await page.locator('#alm-undo-mount [data-action=undo]').click();
  await page.locator('#alm-undo-mount [data-action=clear]').click();
  await page.locator('#alm-undo-mount dialog button[value=cancel]').click();
  await page.locator('#alm-undo-mount [data-action=clear]').click();
  await page.locator('#alm-undo-mount dialog button[value=confirm]').click();
  await expect(page.locator('#f-data')).toHaveValue('');
  await page.locator('#btn-json').click();
  await page.locator('#file-import').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('[1, 2]') });
  await page.locator('#alm-csv-mount input[type=file]').setInputFiles({ name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from('a;b\n1;2') });
  await page.locator('#alm-csv-mount [data-action=parse-paste]').click();
  await page.locator('#plus-load').click();
  await page.locator('#plus-fit').click();
  for (const c of ['single', 'none', 'all']) { await page.locator('#plus-correction').selectOption(c); await page.locator('#plus-fit').click(); }
  await page.locator('#plus-at').fill('');
  await page.locator('#plus-fit').click();
  await page.locator('#plus-data').fill('1,2,3\nx');
  await page.locator('#plus-fit').click();
  await loadExample(page, 'generic');
  await expect(card(page, 'Summary Se (REML)')).toHaveText(GENERIC_SE);
  expect(errors).toEqual([]);
});
