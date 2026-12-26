// nma-dose-response-app end-to-end workflow suite (the B4 "dose-response page"): the core workflow and every
// control group, driven only by real user events (typing, clicks, selects, checkboxes, file upload).
// Selected CSV/JSON/LaTeX values and the DOCX table are compared with the page; DOCX ZIP/XML is parsed,
// chart PNGs are decoded after opening each chart, and PRISMA template content is checked. This is not a Word rendering or PRISMA compliance audit.
// No validation hook (NMAStudio.*, __p61) produces a result.
//
// Reference numbers for the built-in sample (4 studies, 13 rows; Placebo, DrugA, DrugB, DrugC) are R 4.5.1 values
// (webR), pinned below with the call that made them:
//   LOGLIN  lm.wfit(X, effect, 1 / se^2): X = study indicators + one column per drug, log(dose + shift), shift = half the
//           drug's lowest positive dose (2.5, 5, 7.5). The model the page fits for "Log-linear", fixed effect.
//   FP      the same with dose + shift per drug and an indicator for Placebo ("Fractional polynomial": FP(1) per drug,
//           FP(-2) for Placebo, whose doses are all 0).
//   DL      metafor 4.8-0 rma(effect, sei = se, method = "DL") over all 13 rows and per treatment (the WebR card).
//   BIAS    metafor 4.8-0 on the 13 rows: fsn(type = "Rosenthal") 656, fsn(type = "Rosenberg") 374,
//           fsn(type = "Orwin", target = 0.1) 38, tes(): X^2 = 3.3684, p = 0.9668, confint(rma(method = "DL")):
//           I^2 88.63% [77.13, 95.69], selmodel(rma(method = "ML"), type = "stepfun", steps = 0.025): 0.6005.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { assertDocxContent, assertPngContent, assertPrismaContent } from './helpers/nma-download-content.mjs';

const SAMPLE = `study,treatment,dose,effect,se
S1,Placebo,0,0,0.12
S1,DrugA,5,0.28,0.15
S1,DrugB,10,0.42,0.14
S2,Placebo,0,0,0.11
S2,DrugA,10,0.56,0.13
S2,DrugC,15,0.64,0.15
S3,Placebo,0,0,0.1
S3,DrugB,20,0.72,0.13
S3,DrugC,25,0.83,0.14
S4,Placebo,0,0,0.12
S4,DrugA,20,0.82,0.16
S4,DrugB,30,0.92,0.15
S4,DrugC,35,1.02,0.16`;
const DRUGS = ['DrugA', 'DrugB', 'DrugC'];
// LOGLIN: coefficients, per-treatment weighted residual sum of squares, slope * log(10 + shift)
const LOGLIN = { slope: { DrugA: 0.224959, DrugB: 0.219162, DrugC: 0.234546 }, q: { Placebo: 1.261113, DrugA: 0.296562, DrugB: 0.411719, DrugC: 0.314631 },
  target10: { DrugA: 0.5682, DrugB: 0.5935, DrugC: 0.6713 } };
// FP: coefficient * (10 + shift) / highest dose, per-treatment weighted residual sum of squares.
// Recomputed with the joint least-squares design #918 fits (study indicators + one FP(1) term per drug, the Placebo
// arms are the reference with no column, as in dosresmeta / MBNMAdose contrasts): global Q 0.40157, residual df 6.
// The earlier values (0.4193 / 0.3663 / 0.3943, Q 0.1349 / 0.0883 / 0.0155 / 0.0176) came from a design with an extra
// free Placebo level column; they are not what the page fits any more.
const FP = { target10: { DrugA: 0.4879, DrugB: 0.4169, DrugC: 0.4421 }, q: { Placebo: 0.2261, DrugA: 0.0868, DrugB: 0.0307, DrugC: 0.0580 } };
// The page's number format (app.js formatNumber)
const fmt = (v) => Math.abs(v) >= 1000 ? v.toFixed(1) : Math.abs(v) >= 10 ? v.toFixed(2) : v.toFixed(3);
const COL = { treatment: 0, model: 1, detail: 2, n: 3, slope: 5, aic: 8, aicc: 9, bic: 10, q: 11, df: 12, qdf: 13, tau2: 14, rmse: 16, r2: 17, auc: 18, aucMa: 19, target: 20, targetMa: 21, targetCi: 23, sucra: 24, pbest: 25 };

async function open(page, hash = '') {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('nma_wizard_completed', 'true');
      localStorage.setItem('nma_tutorial_completed', 'true');
      localStorage.setItem('nma-quickstart-dismissed', 'true');
    } catch (_) { /* ignore */ }
  });
  await page.goto('/nma-dose-response-app/index.html' + hash);
  await expect(page.locator('#status')).toHaveText('Sample loaded.', { timeout: 60_000 });
  await expect(page.locator('#summaryBody tr')).toHaveCount(4);
}
const tab = (page, name) => page.locator(`.main-nav-tab[data-main-tab="${name}"]`).click();
async function parse(page, text) {
  await tab(page, 'data');
  await page.locator('#csvInput').fill(text);
  await page.locator('#parseCsv').click();
}
const cells = (page, treatment) => page.locator('#summaryBody tr').filter({ has: page.locator('td:first-child', { hasText: new RegExp('^' + treatment + '$') }) }).locator('td');
const table = (page) => page.locator('#summaryBody tr').evaluateAll(trs => trs.map(tr => [...tr.cells].map(c => c.textContent.trim())));
async function download(page, locator) {
  const [d] = await Promise.all([page.waitForEvent('download'), locator.click()]);
  return { name: d.suggestedFilename(), buf: readFileSync(await d.path()) };
}
function csvRows(text) { return text.trim().split('\n').map(l => l.split(',')); }

test.describe.configure({ timeout: 180_000 });

test('sample data on load: data-quality counts, one summary row per treatment, tau² select off for a fixed-effect fit', async ({ page }) => {
  await open(page);
  await expect(page.locator('#csvInput')).toHaveValue(SAMPLE);
  for (const [id, v] of [['qualityRows', '13'], ['qualityUsed', '13'], ['qualityStudies', '4'], ['qualityTreatments', '4'], ['qualityMissingSe', '0'], ['qualityMissingBaseline', '0']])
    await expect(page.locator('#' + id)).toHaveText(v);
  // the only notice on the sample is #918's: Auto withholds the model averages
  await expect(page.locator('#qualityWarnings')).toHaveText(/^Auto: Target MA, AUC MA and model weights are withheld[^]*selected joint fit\.$/);
  await tab(page, 'model');
  await expect(page.locator('#modelSelect')).toHaveValue('auto');
  await expect(page.locator('#referenceSelect option')).toHaveText(['None', 'Placebo', 'DrugA', 'DrugB', 'DrugC']);
  await expect(page.locator('#tau2Method')).toBeDisabled();
  await tab(page, 'advanced');
  await expect(page.locator('#summaryBody tr td:first-child')).toHaveText(['Placebo', 'DrugA', 'DrugB', 'DrugC']);
  expect((await table(page)).map(r => r[COL.n])).toEqual(['4', '3', '3', '3']);
});

test('Log-linear and Fractional polynomial (fixed effect): slopes, Q and target effect equal R weighted least squares', async ({ page }) => {
  await open(page);
  await tab(page, 'model');
  await page.locator('#modelSelect').selectOption('log_linear');
  await tab(page, 'advanced');
  for (const t of DRUGS) {
    await expect(cells(page, t).nth(COL.model)).toHaveText('Log-linear');
    await expect(cells(page, t).nth(COL.slope)).toHaveText(fmt(LOGLIN.slope[t]));
    await expect(cells(page, t).nth(COL.q)).toHaveText(fmt(LOGLIN.q[t]));
    await expect(cells(page, t).nth(COL.target)).toHaveText(fmt(LOGLIN.target10[t]));
  }
  await expect(cells(page, 'Placebo').nth(COL.q)).toHaveText(fmt(LOGLIN.q.Placebo));
  // Global Q is the sum of the per-treatment Q; its df are those of R's lm: 13 rows - 4 study offsets - 3 slopes = 6
  await expect(page.locator('#diagQ')).toHaveText(fmt(Object.values(LOGLIN.q).reduce((a, b) => a + b, 0)));
  await expect(page.locator('#diagDf')).toHaveText('6.000');
  await tab(page, 'model');
  await page.locator('#modelSelect').selectOption('fp');
  await tab(page, 'advanced');
  for (const t of DRUGS) {
    await expect(cells(page, t).nth(COL.detail)).toHaveText('FP(1)');
    await expect(cells(page, t).nth(COL.target)).toHaveText(fmt(FP.target10[t]));
    expect(Math.abs(Number(await cells(page, t).nth(COL.q).textContent()) - FP.q[t]), `${t} Q`).toBeLessThan(0.00051);
  }
  expect(Math.abs(Number(await cells(page, 'Placebo').nth(COL.q).textContent()) - FP.q.Placebo)).toBeLessThan(0.00051);
});

// Was an open fault: with Auto, and with "Random effects" ticked at tau² = 0, the page reported the state after 3
// backfitting sweeps between study offsets and curves, not the least-squares fit. On the sample, Auto selects the
// same FP(-2)/FP(1) structure as "Fractional polynomial" but showed a target effect at dose 10 of 0.484 / 0.413 /
// 0.439 (R lm.wfit: 0.419 / 0.366 / 0.394) and a global Q of 0.376 (R: 0.256); ticking "Random effects" with
// tau² = 0.000 moved Log-linear slopes from 0.225 to 0.226. Both now use the joint least-squares solution.
// STILL OPEN (not tested here): Emax, Hill, random effects with tau² > 0 and the covariate option still report the
// 3-sweep state.
test('Auto (default) and random effects with tau² = 0 report the same least-squares fit as the explicit model', async ({ page }) => {
  await open(page);
  await tab(page, 'advanced');
  for (const t of DRUGS) {
    await expect(cells(page, t).nth(COL.detail)).toHaveText('FP(1)');
    await expect(cells(page, t).nth(COL.target)).toHaveText(fmt(FP.target10[t]));
  }
  // Auto reports the same fit as the explicit model of the structure it selected
  await tab(page, 'model');
  await page.locator('#modelSelect').selectOption('fp');
  await tab(page, 'advanced');
  for (const t of DRUGS) await expect(cells(page, t).nth(COL.target)).toHaveText(fmt(FP.target10[t]));
  await tab(page, 'model');
  await page.locator('#modelSelect').selectOption('log_linear');
  await page.locator('#randomEffectsToggle').check();
  await tab(page, 'advanced');
  await expect(page.locator('#diagTau2')).toHaveText('0.000');
  for (const t of DRUGS) await expect(cells(page, t).nth(COL.slope)).toHaveText(fmt(LOGLIN.slope[t]));
});

test('reference treatment and target dose: effects become relative to the reference and follow the dose', async ({ page }) => {
  await open(page);
  await tab(page, 'model');
  await page.locator('#modelSelect').selectOption('log_linear');
  await page.locator('#referenceSelect').selectOption('DrugA');
  await tab(page, 'advanced');
  await expect(cells(page, 'DrugA').nth(COL.target)).toHaveText('0.000');
  await expect(cells(page, 'DrugB').nth(COL.target)).toHaveText(fmt(LOGLIN.target10.DrugB - LOGLIN.target10.DrugA));
  await expect(cells(page, 'DrugC').nth(COL.target)).toHaveText(fmt(LOGLIN.target10.DrugC - LOGLIN.target10.DrugA));
  await tab(page, 'model');
  await page.locator('#referenceSelect').selectOption('');
  await page.locator('#targetDoseNumber').fill('20');
  await page.locator('#targetDoseNumber').press('Tab');
  await expect(page.locator('#targetDose')).toHaveValue('20');
  await tab(page, 'advanced');
  await expect(cells(page, 'DrugA').nth(COL.target)).toHaveText(fmt(LOGLIN.slope.DrugA * Math.log(22.5)));
  await expect(cells(page, 'DrugC').nth(COL.target)).toHaveText(fmt(LOGLIN.slope.DrugC * Math.log(27.5)));
});

test('every model, toggle, estimator and ranking option gives a summary and leaves no page error', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await open(page);
  await tab(page, 'model');
  for (const m of ['emax', 'hill', 'log_linear', 'fp', 'auto']) {
    await page.locator('#modelSelect').selectOption(m);
    await expect(page.locator('#summaryBody tr')).toHaveCount(4);
  }
  for (const id of ['logDoseToggle', 'showBandsToggle', 'multiArmToggle', 'higherBetterToggle']) {
    await page.locator('#' + id).click();
    await expect(page.locator('#summaryBody tr')).toHaveCount(4);
    await page.locator('#' + id).click();
  }
  await page.locator('#randomEffectsToggle').check();
  await expect(page.locator('#tau2Method')).toBeEnabled();
  for (const m of ['dl', 'pm', 'sj', 'eb', 'reml']) {
    await page.locator('#tau2Method').selectOption(m);
    await expect(page.locator('#summaryBody tr')).toHaveCount(4);
  }
  for (const m of ['sucra', 'pbest', 'target']) await page.locator('#rankMetric').selectOption(m);
  for (const m of ['mild', 'moderate', 'strong', 'none']) await page.locator('#selectionBias').selectOption(m);
  // controls the page declares unavailable stay disabled, each with its reason beside it
  for (const id of ['useKnappHartung', 'showPredictionInterval', 'runExactCI', 'covariateColumns']) {
    await expect(page.locator('#' + id)).toBeDisabled();
    await expect(page.locator(`#${id}-refusal`)).toContainText('Not available');
  }
  expect(errors).toEqual([]);
});

test('pasted data: tabs, CRLF, a BOM, blank lines, upper-case headers and quoted labels give the sample numbers', async ({ page }) => {
  await open(page);
  await tab(page, 'model');
  await page.locator('#modelSelect').selectOption('log_linear');
  const expectSample = async (label = 'DrugA') => {
    await expect(page.locator('#status')).toHaveText('Parsed 13 rows.');
    await expect(page.locator('#qualityTreatments')).toHaveText('4');
    await expect(cells(page, label).nth(COL.slope)).toHaveText(fmt(LOGLIN.slope.DrugA));
  };
  await parse(page, 'x,x\n1,2');                                    // leave the sample, so each case below is a fresh parse
  await parse(page, SAMPLE.replace(/,/g, '\t'));
  await expectSample();
  await parse(page, '﻿' + SAMPLE.replace(/\n/g, '\r\n\r\n'));
  await expectSample();
  await parse(page, SAMPLE.replace('study,treatment,dose,effect,se', 'Study, Treatment, Dose, Effect, SE').replace(/\n/g, ' \n'));
  await expectSample();
  await parse(page, SAMPLE.replace(/DrugA/g, '"Drug A, 5 mg"'));
  await expectSample('Drug A, 5 mg');
});

test('refused data: the row is named, the summary is emptied and no earlier number stays on screen', async ({ page }) => {
  await open(page);
  const refused = async (text, message) => {
    await parse(page, text);
    await expect(page.locator('#qualityWarnings')).toContainText(message);
    await expect(page.locator('#summaryBody tr')).toHaveCount(0);
    await expect(page.locator('#qualityRows')).toHaveText('-');
    await parse(page, SAMPLE);
    await expect(page.locator('#summaryBody tr')).toHaveCount(4);
  };
  await refused(SAMPLE.replace(/,/g, ';').replace(/\./g, ','), 'Invalid CSV row 2');                    // decimal commas
  await refused(SAMPLE.replace('S1,DrugA,5,0.28', 'S1,DrugA,5,−0.28'), 'Invalid CSV row 3');          // Unicode minus
  await refused(SAMPLE.replace('S4,DrugC,35,', 'S4,DrugC,35mg,'), 'Invalid CSV row 14');                 // a unit in the dose
  await refused(SAMPLE.replace('S4,DrugC,35,', 'S4,DrugC,"1,000",'), 'Invalid CSV row 14');              // thousands separator
  await refused(SAMPLE.replace('S1,DrugA,5,0.28,0.15', 'S1,DrugA,5,0.28,0'), 'CSV row 3: positive finite SE required');
  await refused(SAMPLE.replace('S1,DrugA,5,0.28,0.15', 'S1,DrugA,-5,0.28,0.15'), 'Invalid CSV row 3');
  await refused(SAMPLE + '\nS1,DrugA,5,0.28,0.15', 'Duplicate study/treatment/dose at CSV row 15');
  await refused(SAMPLE.split('\n').slice(1).join('\n'), 'Required columns: study, treatment, dose, effect.');
  await refused(SAMPLE.replace('S1,DrugA,5,0.28,0.15', 'S1,DrugA,5,0.28'), 'CSV row 3: wrong number of fields');
});

test('file upload: a CSV with a covariate column is read, and the covariate toggle fits a common slope', async ({ page }) => {
  await open(page);
  // The covariate varies between the arms of a study (a covariate that is constant within every study is absorbed by the study
  // offsets and has no slope: R's lm gives NA, and #918 reports it as not estimable).
  const csv = 'study,treatment,dose,effect,se,covariate\nT1,Pbo,0,0,0.1,50\nT1,X,10,0.5,0.1,55\nT1,X,20,0.8,0.1,45\nT2,Pbo,0,0,0.1,60\nT2,X,5,0.2,0.1,65\nT2,X,40,1.0,0.1,55\nT3,Pbo,0,0,0.1,70\nT3,X,15,0.5,0.12,75\nT3,X,30,0.9,0.1,65\n';
  await page.locator('#fileInput').setInputFiles({ name: 'trial-doses.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.locator('#status')).toHaveText('Loaded trial-doses.csv.');
  await expect(page.locator('#csvInput')).toHaveValue(csv);
  await expect(page.locator('#qualityRows')).toHaveText('9');
  await expect(page.locator('#qualityStudies')).toHaveText('3');
  await expect(page.locator('#summaryBody tr td:first-child')).toHaveText(['Pbo', 'X']);
  await tab(page, 'model');
  await expect(page.locator('#covariateToggle')).toBeEnabled();
  await page.locator('#covariateToggle').check();
  await tab(page, 'advanced');
  await expect(page.locator('#diagCovMean')).toHaveText('59.47');     // precision-weighted mean of the covariate column
  await expect(page.locator('#diagCovBeta')).toHaveText('-0.028');  // lm.wfit (numpy): study indicators + log(dose + 2.5) + centred covariate
});

test('treatments with too few doses for a curve are named, not silently left out of the summary', async ({ page }) => {
  await open(page);
  // FAULT (before the fix): 5 treatments parsed, 3 rows in the Model Summary, "No warnings detected."
  // DrugC, drugc and drugd keep one row each: a single dose has no curve. (Renaming only S4's row, as this test used to,
  // leaves DrugC at two doses, which #918 fits: within-study contrasts with the Placebo arms identify a log-linear slope.)
  await parse(page, SAMPLE.replace('S4,DrugC,35', 'S4,drugc,35').replace('S3,DrugC,25', 'S3,drugd,25'));
  await expect(page.locator('#qualityTreatments')).toHaveText('6');
  await expect(page.locator('#summaryBody tr td:first-child')).toHaveText(['Placebo', 'DrugA', 'DrugB']);
  await expect(page.locator('#qualityWarnings')).toContainText('No curve was fitted for 3 of 6 treatments');
  for (const name of ['DrugC', 'drugc', 'drugd']) await expect(page.locator('#qualityWarnings')).toContainText(name);
  await expect(page.locator('#qualityWarnings')).not.toContainText('No warnings detected');
  await tab(page, 'advanced');
  for (const name of ['DrugC', 'drugc', 'drugd']) await expect(page.locator('#wf-unfitted')).toContainText(name);
  await expect(page.locator('#wf-unfitted')).toContainText('not in the Model Summary');
  // With "Free baseline" the drug curves are identified through the Placebo reference (#918), so Auto and FP fit all four.
  // Sigmoid Emax needs 4 different doses per drug with a free baseline (the sample has 2-3): its drug curves are refused.
  await parse(page, SAMPLE);
  await tab(page, 'model');
  await page.locator('#baselineToggle').check();
  await tab(page, 'advanced');
  await expect(page.locator('#summaryBody tr td:first-child')).toHaveText(['Placebo', 'DrugA', 'DrugB', 'DrugC']);
  await tab(page, 'model');
  await page.locator('#modelSelect').selectOption('hill');
  await tab(page, 'advanced');
  await expect(page.locator('#summaryBody tr td:first-child')).toHaveText(['Placebo']);
  await expect(page.locator('#wf-unfitted')).toContainText('No curve was fitted for 3 of 4 treatments: DrugA, DrugB, DrugC');
  await expect(page.locator('#qualityWarnings')).toContainText('No curve for DrugA, DrugB, DrugC');
  await tab(page, 'model');
  await page.locator('#baselineToggle').uncheck();
  await tab(page, 'advanced');
  await expect(page.locator('#wf-unfitted')).toBeHidden();
});

test('results are marked as out of date when the data box no longer holds the data they were computed from', async ({ page }) => {
  await open(page);
  await expect(page.locator('.wf-stale').first()).toBeHidden();
  // FAULT (before the fix): an empty or header-only box "failed to parse" but every table, chart and export stayed on
  // the previous dataset with nothing on the results to say so; the same after editing the box without parsing.
  await parse(page, 'study,treatment,dose,effect,se');
  await expect(page.locator('#status')).toHaveText('CSV parse failed. Check headers.');
  // #918: refused input clears the earlier results from the page (they used to stay, marked out of date)
  await expect(page.locator('#summaryBody tr')).toHaveCount(0);
  await expect(page.locator('.wf-stale').first()).toBeVisible();
  await expect(page.locator('.wf-stale').first()).toContainText('data box has changed');
  await tab(page, 'advanced');
  await expect(page.locator('.wf-stale').last()).toBeVisible();
  await parse(page, SAMPLE);
  await expect(page.locator('.wf-stale').first()).toBeHidden();
  await page.locator('#csvInput').fill(SAMPLE.replace('0.28', '0.99'));
  await expect(page.locator('.wf-stale').first()).toBeVisible();
  await page.locator('#parseCsv').click();
  await expect(page.locator('.wf-stale').first()).toBeHidden();
});

test('summary CSV, predictions CSV and session JSON carry the numbers, options and row counts on screen', async ({ page }) => {
  await open(page);
  await tab(page, 'model');
  await page.locator('#modelSelect').selectOption('log_linear');
  await page.locator('#referenceSelect').selectOption('Placebo');
  await tab(page, 'advanced');
  const shown = await table(page);
  const csv = csvRows((await download(page, page.locator('#exportSummaryCsv'))).buf.toString('utf8'));
  await expect(page.locator('#exportStatus')).toHaveText('Exported summary CSV.');
  const head = csv[0];
  expect(csv.length - 1).toBe(shown.length);
  const map = { treatment: COL.treatment, model: COL.model, n: COL.n, emax_or_slope: COL.slope, aic: COL.aic, aicc: COL.aicc, bic: COL.bic, q: COL.q, df: COL.df, q_df: COL.qdf, tau2: COL.tau2, rmse: COL.rmse, r2: COL.r2, auc: COL.auc, auc_avg: COL.aucMa, target: COL.target, target_avg: COL.targetMa };
  shown.forEach((row, i) => {
    for (const [name, col] of Object.entries(map)) {
      const raw = csv[i + 1][head.indexOf(name)];
      const want = ['treatment', 'model', 'n'].includes(name) ? raw : fmt(Number(raw));
      expect(row[col].replace(/^-0\.000$/, '0.000'), `${row[0]} ${name}`).toBe(want.replace(/^-0\.000$/, '0.000'));
    }
  });
  expect(csv.slice(1).map(r => r[head.indexOf('tau2_method')])).toEqual(['reml', 'reml', 'reml', 'reml']);
  const pred = csvRows((await download(page, page.locator('#exportPredCsv'))).buf.toString('utf8'));
  expect(pred[0]).toEqual(['treatment', 'dose', 'prediction', 'lower_95', 'upper_95']);
  expect([...new Set(pred.slice(1).map(r => r[0]))]).toEqual(['Placebo', 'DrugA', 'DrugB', 'DrugC']);
  const a = pred.filter(r => r[0] === 'DrugA');
  expect(Number(a[0][1])).toBe(0);
  expect(Number(a[a.length - 1][1])).toBe(35);                       // the largest dose in the data
  // relative to Placebo, the log-linear curve at the last grid dose
  expect(Number(a[a.length - 1][2])).toBeCloseTo(LOGLIN.slope.DrugA * Math.log(37.5), 5);
  const json = JSON.parse((await download(page, page.locator('#exportJson'))).buf.toString('utf8'));
  expect(json.settings).toMatchObject({ reference: 'Placebo', modelChoice: 'log_linear', randomEffects: false, targetDose: 10, higherIsBetter: true });
  expect(json.rawData).toHaveLength(13);
  expect(json.summary.map(s => s.treatment)).toEqual(shown.map(r => r[0]));
  expect(fmt(json.summary[1].target)).toBe(shown[1][COL.target]);
  expect(json.validation.summary).toMatchObject({ rowsTotal: 13, rowsUsed: 13, studiesTotal: 4, treatmentsTotal: 4 });
});

test('LaTeX, Word, chart PNG and template downloads: report values, archive/XML, image decoding and checklist content', async ({ page }) => {
  await open(page);
  await tab(page, 'model');
  await page.locator('#modelSelect').selectOption('log_linear');
  await tab(page, 'advanced');
  const tex = (await download(page, page.locator('#exportLatex'))).buf.toString('utf8');
  expect(tex).toContain('Treatment & Model & Emax / slope & ED50 & AICc & SUCRA & P(best)');
  for (const t of DRUGS) expect(tex).toContain(`${t} & Log-linear & ${fmt(LOGLIN.slope[t])} & N/A`);
  expect(tex).toContain(`Global Q (sum of the per-treatment residual Q): ${fmt(Object.values(LOGLIN.q).reduce((a, b) => a + b, 0))} (df = 6`);
  const docx = await download(page, page.locator('#exportDocx'));
  expect(docx.name).toBe('nma-analysis.docx');
  const shown = await page.locator('#summaryBody tr').evaluateAll(trs => trs.map(tr => [...tr.cells].map(c => c.textContent.trim())));
  assertDocxContent(docx.buf, shown.map(r => [r[COL.treatment], r[COL.detail] !== '-' ? r[COL.detail] : r[COL.model], ...[r[COL.slope], r[6], r[COL.aicc], r[COL.sucra], r[COL.pbest]].map(v => v === '-' ? 'N/A' : v)]));
  // Render each chart before exporting; inactive, never-opened tabs have blank canvases.
  for (const [name, id] of [['dose', 'doseChart'], ['rank', 'rankChart'], ['network', 'networkChart'], ['bias', 'biasChart']]) {
    await page.locator(`#chartTabs [data-tab-button="${name}"]`).click();
    await expect.poll(() => page.locator('#' + id).evaluate(canvas => {
      const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let ink = 0; for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) ink++;
      return ink;
    })).toBeGreaterThan(500);
  }
  const charts = [];
  const collectChart = d => charts.push(d);
  page.on('download', collectChart);
  await page.locator('#exportCharts').click();
  await expect.poll(() => charts.map(d => d.suggestedFilename()).sort()).toEqual(['bias.png', 'dose-response.png', 'network.png', 'ranking.png']);
  page.off('download', collectChart);
  for (const chart of charts) await assertPngContent(page, readFileSync(await chart.path()));
  await tab(page, 'export');
  const table = (await download(page, page.locator('#exportLatexTable'))).buf.toString('utf8');
  expect(table).toContain('Number of studies & 4 & ---');
  expect(table).toContain('not estimated (fixed-effect model)');
  const grade = (await download(page, page.locator('#exportGRADE'))).buf.toString('utf8');
  expect(grade).toContain('| Studies | 4 |');
  expect(grade).toContain('13 data rows analysed');
  expect(grade).toContain('This app does not make GRADE judgements');
  await tab(page, 'model');
  const prisma = await download(page, page.locator('#exportPRISMA'));
  expect(prisma.name).toBe('PRISMA-NMA-checklist.md');
  assertPrismaContent(prisma.buf);
});

test('export status tells the truth when there is nothing to export', async ({ page }) => {
  await open(page);
  await parse(page, SAMPLE.replace('0.28', 'abc'));
  await expect(page.locator('#summaryBody tr')).toHaveCount(0);
  await tab(page, 'advanced');
  // FAULT (before the fix): no file was produced, and the status line said "Exported summary CSV." / "Exported predictions CSV."
  let downloads = 0;
  page.on('download', () => downloads++);
  await page.locator('#exportSummaryCsv').click();
  await expect(page.locator('#exportStatus')).toContainText('Nothing to export');
  await page.locator('#exportPredCsv').click();
  await expect(page.locator('#exportStatus')).toContainText('Nothing to export');
  await expect(page.locator('#exportStatus')).not.toContainText('Exported');
  expect(downloads).toBe(0);
});

test('settings link: copying it and opening it restores every option and the same numbers', async ({ page, context }) => {
  await open(page);
  await tab(page, 'model');
  await page.locator('#modelSelect').selectOption('log_linear');
  await page.locator('#referenceSelect').selectOption('DrugB');
  await page.locator('#higherBetterToggle').uncheck();
  await page.locator('#randomEffectsToggle').check();
  await page.locator('#tau2Method').selectOption('pm');
  await page.locator('#rankMetric').selectOption('sucra');
  await page.locator('#bootstrapSeed').fill('77');
  await tab(page, 'advanced');
  const before = await table(page);
  await page.locator('#copyLink').click();
  await expect(page).toHaveURL(/#settings=/);
  const second = await context.newPage();
  await open(second, new URL(page.url()).hash);
  for (const [id, v] of [['modelSelect', 'log_linear'], ['referenceSelect', 'DrugB'], ['tau2Method', 'pm'], ['rankMetric', 'sucra'], ['bootstrapSeed', '77']])
    await expect(second.locator('#' + id)).toHaveValue(v);
  await expect(second.locator('#higherBetterToggle')).not.toBeChecked();
  await expect(second.locator('#randomEffectsToggle')).toBeChecked();
  expect(await table(second)).toEqual(before);
});

test('bootstrap: a seed reproduces the intervals and ranks, and a changed option clears them with a message', async ({ page }) => {
  await open(page);
  await tab(page, 'model');
  await page.locator('#modelSelect').selectOption('log_linear');
  await page.locator('#bootstrapIter').fill('60');
  await page.locator('#bootstrapSeed').fill('123');
  const run = async () => {
    await page.locator('#runBootstrap').click();
    await expect(page.locator('#bootstrapStatus')).toContainText(/^Completed \(60\/60 bands/, { timeout: 120_000 });
    return (await table(page)).map(r => [r[COL.targetCi], r[COL.sucra], r[COL.pbest]]);
  };
  const first = await run();
  expect(first[1][0]).toMatch(/^\d\.\d{3} to \d\.\d{3}$/);
  // the interval contains the estimate, SUCRA and P(best) are percentages
  const rows = await table(page);
  for (const r of rows.slice(1)) {
    const [lo, hi] = r[COL.targetCi].split(' to ').map(Number);
    expect(lo).toBeLessThanOrEqual(Number(r[COL.target]));
    expect(hi).toBeGreaterThanOrEqual(Number(r[COL.target]));
    expect(r[COL.sucra]).toMatch(/^\d+\.\d%$/);
  }
  await page.locator('#clearBootstrap').click();
  expect((await table(page))[1][COL.targetCi]).toBe('-');
  expect(await run()).toEqual(first);
  await page.locator('#modelSelect').selectOption('fp');
  await expect(page.locator('#bootstrapStatus')).toContainText('Bootstrap cleared due to setting changes');
  expect((await table(page))[1][COL.targetCi]).toBe('-');
});

test('bias and heterogeneity buttons that disagree with metafor are refused, and the arm-pooling ones refuse on multi-arm studies', async ({ page }) => {
  await open(page);
  await tab(page, 'bias');
  // FAULT (before the fix), on the sample rows: Rosenthal 458 (metafor::fsn 656: the page used 1.96, not the one-sided
  // 1.645); Rosenberg 21620 (R 374: the page multiplied by the sum of weights, not k); excess significance p = 0.428
  // (metafor::tes X² = 3.37, p = 0.967: one of the two chi-square terms was missing); 3PSM "adjusted 0.389, eta 1.00"
  // (the unadjusted mean; metafor::selmodel 0.60); Q-profile I² "88.6% [99.8, 99.8]" (metafor::confint [77.1, 95.7]).
  for (const id of ['runRosenthal', 'runRosenberg', 'runExcessSig', 'run3PSM']) {
    await expect(page.locator('#' + id)).toBeDisabled();
    await expect(page.locator(`#${id}-refusal`)).toContainText('Not available');
  }
  await expect(page.locator('#runRosenthal-refusal')).toContainText('656');
  await expect(page.locator('#runRosenberg-refusal')).toContainText('374');
  // Orwin's N (metafor::fsn(type = "Orwin") = 38 on the 13 rows) treats every dose arm as a study; #918 refuses it, like
  // every other method that pools one effect per study, when studies have several arms
  await page.locator('#runOrwin').click();
  await expect(page.locator('#failsafeResult')).toContainText('Not run: this method pools one effect per study');
  await tab(page, 'advanced');
  await expect(page.locator('#runQProfile')).toBeDisabled();
  await expect(page.locator('#runQProfile-refusal')).toContainText('77.1');
});

test('buttons with nothing behind them are disabled with the reason, on every tab', async ({ page }) => {
  await open(page);
  // FAULT (before the fix): 89 enabled buttons (the whole Clinical tab: diagnostic accuracy, IPD, time-to-event; most of the
  // Advanced method panels; BibTeX / DOCX / PDF / HTML report) and 4 export option checkboxes did nothing at all when used.
  const DEAD = ('assessDTAHet assessMCID checkPH computeAUC convertADtoIPD convertTo2x2 exportBMAWeights exportBMApredictions exportBiasClassification exportBibTeX '
    + 'exportCovarianceMatrix exportDOCX exportDTAReport exportHTML exportIPDForest exportIPDReport exportIPDReportAdvanced exportIncoherencePlot exportMixturePlot '
    + 'exportNMARankings exportPDF exportPETPEESEPlot exportSROCCurve exportSROCPlot exportSurvivalPlot exportTTEReport exportVariableImportance exportYoudenReport '
    + 'exportZeroInflationReport extractHR loadDTATemplate loadIPDTemplate loadTTETemplate plotSROC plotSchoenfeld poolDOR poolHR poolLR poolRMST pooledKM '
    + 'predictDeepLearning predictGradientBoosting predictIPD reconstructKM runAdaptiveReestimation runBMAHeterogeneity runBMAdoseResponse runBetaBinomialBayesian '
    + 'runBivariateMA runChangePointDetection runComponentNMAAdvanced runCopulaBivariate runCostBenefitThreshold runDTAMetaAnalysis runDeepLearningMetaAnalysis '
    + 'runDiscrepancyPriors runEnsembleSelection runFractionalPoly runHSROC runIPDDoseResponse runIPDMetaAnalysis runIPDSubgroup runIncoherenceAssessment '
    + 'runInformativePriorBayesian runInteractionIPD runJointModellingCholesky runLatentClassMA runMTC runMultiArmSampleSize runMultivariateBayesianMissing '
    + 'runNMAMissingData runNetworkMetaRegression runNonInferiority runOneStageIPD runPrecisionSampleSize runROCOptimal runRandomForestHeterogeneity '
    + 'runSVMBiasDetection runSpikeSlabSubgroups runStackingMA runSubgroupDetection runSurvivalNMA runTrimFillBootstrap runTwoStageIPD runWeightFunctionBias '
    + 'runYoudenOptimization runZeroCellBootstrap runZeroInflatedBetaBinomial thresholdEffect exportWatermark exportTimestamp exportReproducibility exportCitation').split(' ');
  expect(DEAD).toHaveLength(93);
  const state = await page.evaluate((ids) => ids.map(id => {
    const el = document.getElementById(id), note = document.getElementById(id + '-refusal');
    return { id, exists: !!el, disabled: !!el && el.disabled, note: note ? note.textContent : '' };
  }), DEAD);
  expect(state.filter(s => !s.exists).map(s => s.id)).toEqual([]);
  expect(state.filter(s => !s.disabled).map(s => s.id)).toEqual([]);
  expect(state.filter(s => !/nothing is implemented behind this control/.test(s.note)).map(s => s.id)).toEqual([]);
  // the Clinical tab no longer offers an enabled button that does nothing
  await tab(page, 'clinical');
  await expect(page.locator('main button[id]:visible:enabled:not(#webrRunBtn)')).toHaveCount(0);   // the WebR card sits below every tab
  await expect(page.locator('#runBivariateMA-refusal')).toBeVisible();
});

test('Results side panel: filled from the analysis on screen, with the current version and repository in the citation', async ({ page }) => {
  await open(page);
  await tab(page, 'model');
  await page.locator('#modelSelect').selectOption('log_linear');
  await page.locator('#resultsToggle').click();
  // FAULT (before the fix): the panel the wizard points to ("see all computed statistics in one place") showed "—" for
  // every result after any analysis, "Method: REML" whatever was selected, version 2.0.0 and a repository that is not this one.
  await expect(page.locator('#resultPooledEffect')).toHaveText('Not applicable');
  await expect(page.locator('#resultPooledCI')).toContainText('one curve per treatment');
  await expect(page.locator('#resultI2')).toHaveText(await page.locator('#diagI2').textContent());
  await expect(page.locator('#resultTau2')).toHaveText(await page.locator('#diagTau2').textContent());
  await expect(page.locator('#resultTau2Method')).toContainText('fixed-effect');
  await expect(page.locator('#resultBestTreatment')).toHaveText('DrugC');           // highest log-linear target effect at dose 10
  await expect(page.locator('#resultSUCRA')).toContainText(`target effect ${fmt(LOGLIN.target10.DrugC)} at dose 10`);
  await expect(page.locator('#citationText')).toContainText('Version 2.0.1');
  await expect(page.locator('#citationText')).toContainText('github.com/mahmood726-cyber/allmeta');
  await page.locator('#resultsPanel .wizard-close').click();
  await page.locator('#higherBetterToggle').uncheck();
  await page.locator('#randomEffectsToggle').check();
  await page.locator('#tau2Method').selectOption('dl');
  await page.locator('#resultsToggle').click();
  await expect(page.locator('#resultBestTreatment')).toHaveText('Placebo');
  await expect(page.locator('#resultTau2Method')).toHaveText('Method: DerSimonian-Laird');
});

test('worked examples: each one loads its rows, says what was not fitted, and the panel says the numbers are illustrative', async ({ page }) => {
  await open(page);
  await page.locator('#examplesToggle').click();
  // FAULT (before the fix): rows labelled Cipriani2018, UKPDS, Polack2020 ... carried hand-entered numbers with nothing to
  // say they are illustrative, and three examples loaded into an empty or one-row summary with no explanation.
  await expect(page.locator('#examplesNote')).toContainText('illustrative');
  await expect(page.locator('#examplesNote')).toContainText('not extracted from the named publications');
  // Fitted rows per example under #918's joint model (summary order). Checked with numpy on each example's rows (log-linear
  // design, study indicators + one log(dose + shift) column per drug): the antidepressant, diabetes, vaccine, IPD and
  // component networks are full column rank, the diagnostic and publication-bias networks are rank deficient (their arms
  // have no other arm in the same study), so those two fit no curve. A drug with one dose level (the vaccines, most
  // component arms, Glyburide) still gets no per-treatment curve: "too few different doses".
  const expected = [['antidepressants', '12', 4, ['Fluoxetine', 'Placebo', 'Sertraline', 'Paroxetine']],
    ['diabetes', '9', 4, ['Metformin', 'Placebo', 'Rosiglitazone']], ['vaccine', '8', 5, ['Placebo']], ['diagnostic', '5', 2, []],
    ['ipd', '7', 2, ['DrugA', 'Placebo']], ['pubBias', '10', 1, []], ['component', '9', 6, ['A+B', 'Placebo']]];
  for (const [key, rows, treatments, fitted] of expected) {
    if (!(await page.locator('#examplesPanel.open').count())) await page.locator('#examplesToggle').click();
    await page.locator(`.example-card[onclick*="'${key}'"]`).click();
    await expect(page.locator('#status')).toHaveText(`Parsed ${rows} rows.`);
    await expect(page.locator('#qualityRows')).toHaveText(rows);
    await expect(page.locator('#qualityTreatments')).toHaveText(String(treatments));
    await expect(page.locator('#summaryBody tr td:first-child')).toHaveText(fitted);
    const notFitted = treatments - fitted.length;
    if (notFitted > 0) await expect(page.locator('#qualityWarnings')).toContainText(`No curve was fitted for ${notFitted} of ${treatments} treatment`);
    else await expect(page.locator('#qualityWarnings')).not.toContainText('No curve was fitted');
    if (key === 'diagnostic' || key === 'pubBias') await expect(page.locator('#qualityWarnings')).toContainText('the data do not identify it');
    await expect(page.locator('.wf-stale').first()).toBeHidden();
  }
});

test('charts: every tab draws on its canvas, titles follow the options, NNT calculator matches hand arithmetic', async ({ page }) => {
  await open(page);
  const inked = (id) => page.locator('#' + id).evaluate(c => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
    return n;
  });
  for (const [name, id, title] of [['dose', 'doseChart', 'Dose Response Curves'], ['rank', 'rankChart', 'Target Dose Ranking'], ['network', 'networkChart', 'Treatment Network'], ['bias', 'biasChart', 'Bias & Robustness']]) {
    await page.locator(`#chartTabs [data-tab-button="${name}"]`).click();
    await expect(page.locator('#chartHeader')).toHaveText(title);
    await expect.poll(() => inked(id)).toBeGreaterThan(500);
  }
  await page.locator('#chartTabs [data-tab-button="rank"]').click();
  await expect(page.locator('#rankTitle')).toHaveText('Target effect (higher best)');
  await tab(page, 'model');
  await page.locator('#higherBetterToggle').uncheck();
  await expect(page.locator('#rankTitle')).toHaveText('Target effect (lower best)');
  await page.locator('#rankMetric').selectOption('sucra');
  await expect(page.locator('#rankTitle')).toHaveText('SUCRA');
  await page.locator('#chartTabs [data-tab-button="bias"]').click();
  await page.locator('#biasPlotSelect').selectOption('baujat');
  await page.locator('#chartTabs [data-tab-button="diagnostics"]').click();
  await page.locator('#diagnosticPlotSelect').selectOption('qq');
  await expect.poll(() => inked('diagnosticsChart')).toBeGreaterThan(500);
  // NNT: OR 0.5 at a control risk of 0.20 -> treated risk 0.1111, ARR 8.9%, NNT ceiling(1 / 0.0889) = 12; OR 2 -> NNH 8
  await tab(page, 'data');
  await page.locator('#nntCER').fill('0.2');
  await page.locator('#nntEffect').fill('0.5');
  await page.locator('#calcNNT').click();
  await expect(page.locator('#nntValue')).toHaveText('12');
  await expect(page.locator('#arrValue')).toHaveText('8.9%');
  await page.locator('#nntEffect').fill('2');
  await page.locator('#calcNNT').click();
  await expect(page.locator('#nnhValue')).toHaveText('8');
  await page.locator('#calcNNTFromPooled').click();
  await expect(page.locator('#notification-container')).toContainText('No single pooled effect');
});

test('WebR card: per-treatment DerSimonian-Laird pooling equals metafor in the bundled R', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'the bundled webR run is exercised once, in Chromium');
  test.setTimeout(300_000);
  await open(page);
  await tab(page, 'export');
  await page.locator('#webrRunBtn').click();
  const res = page.locator('#webrResults');
  await expect(res).toContainText('Overall Pooled', { timeout: 240_000 });
  await expect(res).toContainText('metafor 4.8-0 rma(method="DL")');
  // DL: rma(effect, sei = se, method = "DL") on the 13 rows: 0.468252, SE 0.108843, tau² 0.135498, I² 88.63, Q 105.5086
  const overall = res.locator('table').first();
  await expect(overall.locator('tr', { hasText: 'Pooled Effect' })).toContainText(/0\.468252\s*0\.468252/);
  await expect(overall.locator('tr', { hasText: 'tau-squared' })).toContainText(/0\.135498\s*0\.135498/);
  await expect(overall.locator('tr', { hasText: 'Q statistic' })).toContainText(/105\.5086\s*105\.5086/);
  // per treatment (DrugA: 0.549620, tau² 0.043679; DrugC: 0.824696, tau² 0.011293)
  await expect(res).toContainText(/DrugA \(k = 3\)[\s\S]*0\.549620\s*0\.549620/);
  await expect(res).toContainText(/DrugC \(k = 3\)[\s\S]*0\.824696\s*0\.824696/);
  await expect(res).not.toContainText('✗');
});

test('keyboard only: move between the main tabs, change the model and parse data without a mouse', async ({ page }) => {
  await open(page);
  await page.locator('.main-nav-tab[data-main-tab="model"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#modelSelect')).toBeVisible();
  await page.locator('#referenceSelect').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#modelSelect')).toBeFocused();
  await page.locator('#modelSelect').selectOption('log_linear');
  await page.keyboard.press('Tab');
  await expect(page.locator('#baselineToggle')).toBeFocused();
  await page.locator('.main-nav-tab[data-main-tab="data"]').focus();
  await page.keyboard.press('Enter');
  await page.locator('#csvInput').focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('study,treatment,dose,effect,se\nA1,P,0,0,0.1\nA1,D,10,0.5,0.1\nA2,P,0,0,0.1\nA2,D,20,0.7,0.1\nA3,P,0,0,0.1\nA3,D,40,0.9,0.1');
  await page.locator('#parseCsv').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#status')).toHaveText('Parsed 6 rows.');
  await expect(page.locator('#summaryBody tr td:first-child')).toHaveText(['P', 'D']);
});

test('no page errors while every enabled button on every tab is pressed', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());                                 // "Enter expected effect size." style prompts
  page.on('download', () => {});
  await open(page);
  let pressed = 0;
  for (const name of ['data', 'model', 'bias', 'advanced', 'clinical', 'export']) {
    await tab(page, name);
    const ids = await page.locator('main button[id]:visible:enabled').evaluateAll(bs => bs.map(b => b.id));
    for (const id of ids) {
      if (id === 'webrRunBtn' || id === 'btn-bus-load') continue;      // R download and the cross-tool bus have their own tests
      await page.locator('#' + id).dispatchEvent('click');
      pressed++;
    }
    await page.waitForTimeout(300);
  }
  expect(pressed).toBeGreaterThan(40);
  await page.locator('#themeToggle').click();
  await tab(page, 'data');
  await page.locator('#featureSearch').fill('Egger');
  await page.locator('#resultsToggle').click();
  await page.locator('#examplesToggle').click();
  await expect(page.locator('#status')).not.toHaveText('WASM load failed.');
  expect(errors).toEqual([]);
});

// #918 and #1170 disagreed here. #1170 kept Target MA / AUC MA as AICc-weighted averages over per-curve candidate fits
// refitted at the joint offsets; #918 withholds them, because those candidates are not one jointly fitted, identified and
// jointly scored ensemble (the averaged curves were not the reported joint network fit). The consolidated page follows
// #918: Target and AUC describe the selected joint least-squares fit, the averages and model weights show '-'.
test('Auto withholds Target MA, AUC MA and model weights; Target and AUC are the selected joint fit', async ({ page }) => {
  await open(page);
  await tab(page, 'advanced');
  for (const t of DRUGS) {
    await expect(cells(page, t).nth(COL.target)).toHaveText(fmt(FP.target10[t]));
    await expect(cells(page, t).nth(COL.targetMa)).toHaveText('-');
    await expect(cells(page, t).nth(COL.aucMa)).toHaveText('-');
  }
  await expect(page.locator('#qualityWarnings')).toContainText('Target MA, AUC MA and model weights are withheld');
  const actual = await page.evaluate(() => window._nmaState.lastStats.map(s => [s.treatment, s.targetAvg]));
  for (const [, value] of actual) expect(Number.isFinite(value)).toBe(false);
});
