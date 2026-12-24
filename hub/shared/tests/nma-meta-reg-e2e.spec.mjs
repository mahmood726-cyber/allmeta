// nma-meta-reg end-to-end workflow suite: every control of the network meta-regression page, driven only by
// real user events (typing, selects, clicks, keyboard) in the served page, with every download read back and
// compared with what the page shows. No validation hook (__almLastNmaMetaReg, AlmRCheck) is called here.
//
// Reference numbers. The page's own "Download R script" was run for each configuration below in the repo's
// webR (R 4.5.1, netmeta 3.4-0): netmeta::netmetareg(net, covar = covariate, method.tau = <method>,
// reference.group = <ref>, consistency = <TRUE|FALSE>, assumption = <"independent"|"common">) on order-preserving
// treatment codes, and ended MATCH n/n. The constants here are those values at the page's display rounding.
// netmeta 3.4-0 cannot run consistency = FALSE at all (check_Ival() subscripts a list with itself:
// "invalid subscript type 'list'"); the UMIE constants were confirmed with that one check replaced by a no-op
// (MATCH 77/77 independent, 69/69 common), and the page's verdict for that case is tested below.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const DEFAULT = `S01, A, B, -0.30, 0.10, 50
S02, A, B, -0.25, 0.12, 55
S03, A, B, -0.40, 0.11, 45
S04, A, B, -0.35, 0.10, 65
S05, A, C, -0.45, 0.13, 50
S06, A, C, -0.50, 0.12, 60
S07, A, C, -0.48, 0.11, 70
S08, B, C, -0.15, 0.14, 55
S09, B, C, -0.20, 0.13, 60
S10, A, B, -0.32, 0.10, 70`;
const rename = (text, map) => text.split('\n').map((l) => { const p = l.split(', '); p[1] = map[p[1]]; p[2] = map[p[2]]; return p.join(', '); }).join('\n');
// Treatment names with a hyphen and a space (the names netmetareg itself mishandles without recoding).
const NAMED = rename(DEFAULT, { A: 'Placebo', B: 'Drug-B', C: 'New drug' });
// Heterogeneous network with one three-arm study (S11, all three contrasts supplied).
const HET = `S01, A, B, -0.30, 0.10, 50
S02, A, B, -0.05, 0.12, 55
S03, A, B, -0.70, 0.11, 45
S04, A, B, -0.35, 0.10, 65
S05, A, C, -0.45, 0.13, 50
S06, A, C, -0.90, 0.12, 60
S07, A, C, -0.18, 0.11, 70
S08, B, C, -0.15, 0.14, 55
S09, B, C, -0.50, 0.13, 60
S10, A, B, -0.32, 0.10, 70
S11, A, B, 0.10, 0.20, 62
S11, A, C, -0.20, 0.21, 62
S11, B, C, -0.30, 0.22, 62
S12, B, C, 0.05, 0.15, 48`;
const ARM_BINARY = `T1, Placebo, 12, 100, 50
T1, Drug-B, 8, 100, 50
T2, Placebo, 20, 150, 55
T2, Drug-B, 11, 148, 55
T3, Placebo, 9, 80, 45
T3, New drug, 5, 82, 45
T4, Placebo, 30, 200, 65
T4, New drug, 18, 198, 65
T5, Drug-B, 14, 120, 60
T5, New drug, 10, 118, 60
T6, Placebo, 15, 90, 70
T6, Drug-B, 9, 92, 70
T6, New drug, 7, 91, 70
T7, Placebo, 22, 140, 58
T7, Drug-B, 15, 141, 58
T8, Placebo, 11, 70, 52
T8, New drug, 6, 72, 52`;
const ARM_CONTINUOUS = `T1, Placebo, 10.2, 3.1, 50, 50
T1, Drug-B, 8.9, 3.0, 50, 50
T2, Placebo, 11.0, 2.8, 75, 55
T2, Drug-B, 9.1, 2.9, 74, 55
T3, Placebo, 10.5, 3.3, 40, 45
T3, New drug, 8.0, 3.2, 41, 45
T4, Placebo, 9.8, 3.0, 100, 65
T4, New drug, 7.9, 3.1, 99, 65
T5, Drug-B, 9.0, 2.7, 60, 60
T5, New drug, 8.2, 2.9, 59, 60
T6, Placebo, 10.9, 3.4, 45, 70
T6, Drug-B, 9.6, 3.2, 46, 70
T6, New drug, 8.1, 3.3, 45, 70
T7, Placebo, 10.1, 2.9, 70, 58
T7, Drug-B, 8.8, 3.0, 71, 58
T8, Placebo, 10.6, 3.1, 35, 52
T8, New drug, 8.4, 3.0, 36, 52`;

async function open(page) {
  await page.goto('/nma-meta-reg/index.html');
  await expect(page.locator('#btn-rscript')).toBeVisible();
  await expect(page.locator('#alm-export-mount [data-action="json"]')).toBeVisible();
  await expect(page.locator('#beta tbody tr')).toHaveCount(2);
}
const fitButton = (page) => page.getByRole('button', { name: 'Fit network meta-regression' });
async function fit(page, o = {}) {
  if (o.input) await page.locator('#f-input').selectOption(o.input);
  if (o.src !== undefined) await page.locator('#src').fill(o.src);
  for (const k of ['sm', 'model', 'assumption', 'method']) if (o[k]) await page.locator('#f-' + k).selectOption(o[k]);
  if (o.ref !== undefined) await page.locator('#f-ref').fill(o.ref);
  if (o.predict !== undefined) await page.locator('#f-predict').fill(o.predict);
  await fitButton(page).click();
}
const card = (page, name) => page.locator('#summary .card').filter({ has: page.locator('.k', { hasText: new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }) }).locator('.v');
const failure = (page) => page.locator('#summary .card', { hasText: 'Fit failed' });
const tableRows = (page, id) => page.locator(`#${id} tbody tr`).evaluateAll((trs) => trs.map((tr) => [...tr.cells].map((c) => c.textContent)));
async function download(page, locator) {
  const [d] = await Promise.all([page.waitForEvent('download'), locator.click()]);
  return { name: d.suggestedFilename(), buf: readFileSync(await d.path()) };
}
const exportBar = (page) => page.locator('#alm-export-mount');

test.describe.configure({ timeout: 120_000 });

test('built-in example: the default fit shows the netmetareg numbers and labels', async ({ page }) => {
  await open(page);
  await expect(card(page, 'Method')).toHaveText('REML');
  await expect(card(page, 'QE (df)')).toHaveText('1.106 (6)');
  await expect(card(page, 'x̄ (covariate mean)')).toHaveText('58.00');
  await expect(card(page, 'τ²')).toHaveText('0.0000');
  await expect(card(page, 'n rows')).toHaveText('10');
  await expect(card(page, 'p (params)')).toHaveText('4');
  await expect(card(page, 'Reference')).toHaveText('A');
  await expect(card(page, 'Treatments')).toHaveText('3');
  await expect(page.locator('#beta-title')).toHaveText('β̂ at the mean covariate (x̄)');
  expect(await tableRows(page, 'beta')).toEqual([
    ['B vs A', '-0.3217', '0.0439', '-0.408, -0.236'],
    ['C vs A', '-0.4828', '0.0602', '-0.601, -0.365']]);
  expect(await tableRows(page, 'gamma')).toEqual([
    ['B vs A', '0.0010', '0.0049', '-0.009, 0.011'],
    ['C vs A', '-0.0012', '0.0081', '-0.017, 0.015']]);
  await expect(page.locator('#pred thead th')).toHaveText(['Covariate', 'B vs A', 'C vs A']);
  expect(await tableRows(page, 'pred')).toEqual([
    ['40.00', '-0.339 (-0.530, -0.148)', '-0.460 (-0.798, -0.123)'],
    ['50.00', '-0.329 (-0.443, -0.216)', '-0.473 (-0.669, -0.277)'],
    ['60.00', '-0.320 (-0.409, -0.231)', '-0.485 (-0.599, -0.372)'],
    ['70.00', '-0.310 (-0.458, -0.163)', '-0.498 (-0.691, -0.304)']]);
  await expect(page.locator('#summary')).toContainText('Predictions at 40 are outside the observed covariate range (45 to 70): extrapolations.');
});

test('reference treatment: names with a hyphen or a space are fitted as named, each as reference', async ({ page }) => {
  await open(page);
  await fit(page, { src: NAMED, ref: 'Placebo' });
  await expect(card(page, 'Reference')).toHaveText('Placebo');
  expect(await tableRows(page, 'beta')).toEqual([
    ['Drug-B vs Placebo', '-0.3217', '0.0439', '-0.408, -0.236'],
    ['New drug vs Placebo', '-0.4828', '0.0602', '-0.601, -0.365']]);
  await fit(page, { ref: 'Drug-B' });
  await expect(card(page, 'Reference')).toHaveText('Drug-B');
  expect(await tableRows(page, 'beta')).toEqual([
    ['New drug vs Drug-B', '-0.1612', '0.0641', '-0.287, -0.035'],
    ['Placebo vs Drug-B', '0.3217', '0.0439', '0.236, 0.408']]);
  await fit(page, { ref: 'New drug' });
  await expect(card(page, 'Reference')).toHaveText('New drug');
  expect(await tableRows(page, 'beta')).toEqual([
    ['Drug-B vs New drug', '0.1612', '0.0641', '0.035, 0.287'],
    ['Placebo vs New drug', '0.4828', '0.0602', '0.365, 0.601']]);
  expect(await tableRows(page, 'gamma')).toEqual([
    ['Drug-B vs New drug', '0.0022', '0.0094', '-0.016, 0.021'],
    ['Placebo vs New drug', '0.0012', '0.0081', '-0.015, 0.017']]);
  await expect(page.locator('#pred thead th')).toHaveText(['Covariate', 'Drug-B vs New drug', 'Placebo vs New drug']);
  await expect(page.locator('#plot-host')).toContainText('Effect (β̂ vs New drug)');
  // A blank field takes the first label in sort order and says which; an unknown label is refused, not replaced.
  await fit(page, { ref: '' });
  await expect(card(page, 'Reference')).toHaveText('Drug-B');
  await fit(page, { ref: 'placebo' });
  await expect(failure(page)).toContainText("reference treatment 'placebo' is not a treatment in the data (Drug-B, New drug, Placebo)");
  await expect(page.locator('#beta tbody tr')).toHaveCount(0);
});

test('estimation method: REML, ML and fixed effect on a heterogeneous network with a three-arm study', async ({ page }) => {
  await open(page);
  await fit(page, { src: HET });
  await expect(card(page, 'Method')).toHaveText('REML');
  await expect(card(page, 'QE (df)')).toHaveText('44.618 (9)');
  await expect(card(page, 'Dropped multi-arm contrasts')).toHaveText('1');
  await expect(card(page, 'n rows')).toHaveText('13');
  await expect(card(page, 'x̄ (covariate mean)')).toHaveText('57.85');
  await expect(card(page, 'τ²')).toHaveText('0.0627');
  expect(await tableRows(page, 'beta')).toEqual([
    ['B vs A', '-0.2826', '0.1036', '-0.486, -0.079'],
    ['C vs A', '-0.4970', '0.1191', '-0.730, -0.264']]);
  await fit(page, { method: 'ML' });
  await expect(card(page, 'Method')).toHaveText('ML');
  await expect(card(page, 'τ²')).toHaveText('0.0382');
  expect((await tableRows(page, 'beta'))[0]).toEqual(['B vs A', '-0.2869', '0.0856', '-0.455, -0.119']);
  await fit(page, { method: 'FE' });
  await expect(card(page, 'Method')).toHaveText('FE');
  await expect(card(page, 'τ²')).toHaveText('0.0000');
  expect(await tableRows(page, 'beta')).toEqual([
    ['B vs A', '-0.3148', '0.0425', '-0.398, -0.232'],
    ['C vs A', '-0.5162', '0.0545', '-0.623, -0.409']]);
  expect(await tableRows(page, 'gamma')).toEqual([
    ['B vs A', '0.0121', '0.0048', '0.003, 0.022'],
    ['C vs A', '0.0086', '0.0071', '-0.005, 0.022']]);
});

test('interaction model and slopes: common slope, UMIE, UMIE with a common slope', async ({ page }) => {
  await open(page);
  await fit(page, { src: HET, assumption: 'common' });
  await expect(card(page, 'Model')).toHaveText('Consistency, common slope');
  await expect(card(page, 'QE (df)')).toHaveText('44.828 (10)');
  await expect(card(page, 'p (params)')).toHaveText('3');
  expect(await tableRows(page, 'gamma')).toEqual([['Common slope (every treatment vs A)', '0.0121', '0.0102', '-0.008, 0.032']]);
  expect((await tableRows(page, 'beta'))[0]).toEqual(['B vs A', '-0.2938', '0.0976', '-0.485, -0.102']);

  await fit(page, { model: 'umie', assumption: 'independent' });
  await expect(card(page, 'Model')).toHaveText('UMIE, independent slopes');
  await expect(card(page, 'QE (df)')).toHaveText('43.636 (8)');
  await expect(card(page, 'τ²')).toHaveText('0.0706');
  await expect(page.locator('#beta-title')).toHaveText('d̂ at covariate 0 (UMIE: effects are consistent at covariate 0)');
  await expect(page.locator('#gamma-title')).toHaveText('γ̂ (comparison × covariate interaction, UMIE)');
  await expect(page.locator('#gamma-col')).toHaveText('Comparison');
  expect(await tableRows(page, 'beta')).toEqual([
    ['B vs A', '-1.2054', '0.7460', '-2.667, 0.257'],
    ['C vs A', '-0.6629', '1.0733', '-2.767, 1.441']]);
  expect(await tableRows(page, 'gamma')).toEqual([
    ['B vs A', '0.0157', '0.0128', '-0.009, 0.041'],
    ['C vs A', '0.0034', '0.0176', '-0.031, 0.038'],
    ['C vs B', '-0.0140', '0.0216', '-0.056, 0.028']]);
  await expect(page.locator('#pred thead th')).toHaveText(['Covariate', 'B vs A', 'C vs A', 'C vs B']);
  await expect(page.locator('#plot-host')).toContainText('Effect (comparison)');

  await fit(page, { assumption: 'common', ref: 'C' });
  await expect(card(page, 'Model')).toHaveText('UMIE, common slope');
  await expect(card(page, 'Reference')).toHaveText('C');
  expect(await tableRows(page, 'beta')).toEqual([
    ['A vs C', '0.5303', '0.3572', '-0.170, 1.230'],
    ['B vs C', '0.2109', '0.1805', '-0.143, 0.565']]);
  expect(await tableRows(page, 'gamma')).toEqual([['Common slope (every comparison)', '0.0007', '0.0043', '-0.008, 0.009']]);

  // Back to the defaults: the default model shows no Model card and the default titles return.
  await fit(page, { model: 'consistency', assumption: 'independent', ref: 'A' });
  await expect(card(page, 'Model')).toHaveCount(0);
  await expect(page.locator('#beta-title')).toHaveText('β̂ at the mean covariate (x̄)');
  await expect(page.locator('#gamma-col')).toHaveText('Treatment vs ref');
  await expect(card(page, 'τ²')).toHaveText('0.0627');
});

test('arm-level events/n input: OR, RR and RD; a measure that does not apply is refused', async ({ page }) => {
  await open(page);
  await page.locator('#f-input').selectOption('arm-binary');
  await expect(page.locator('#src-format')).toHaveText('One row per arm: studyId, treatment, events, n, covariate (covariate the same in every arm of a study)');
  await fit(page, { src: ARM_BINARY, ref: 'Placebo' });
  await expect(card(page, 'Arm input')).toHaveText('OR, 17 arms');
  await expect(card(page, 'Studies not estimable (excluded)')).toHaveText('0');
  await expect(card(page, 'n rows')).toHaveText('9');
  await expect(card(page, 'Dropped multi-arm contrasts')).toHaveText('1');
  expect(await tableRows(page, 'beta')).toEqual([
    ['Drug-B vs Placebo', '-0.4949', '0.1910', '-0.869, -0.121'],
    ['New drug vs Placebo', '-0.7029', '0.2123', '-1.119, -0.287']]);
  await fit(page, { sm: 'RR', ref: 'Drug-B' });
  await expect(card(page, 'Arm input')).toHaveText('RR, 17 arms');
  expect(await tableRows(page, 'beta')).toEqual([
    ['New drug vs Drug-B', '-0.1876', '0.2268', '-0.632, 0.257'],
    ['Placebo vs Drug-B', '0.4373', '0.1699', '0.104, 0.770']]);
  await fit(page, { sm: 'RD', ref: 'New drug', method: 'ML' });
  await expect(card(page, 'Arm input')).toHaveText('RD, 17 arms');
  expect(await tableRows(page, 'beta')).toEqual([
    ['Drug-B vs New drug', '0.0182', '0.0226', '-0.026, 0.062'],
    ['Placebo vs New drug', '0.0681', '0.0198', '0.029, 0.107']]);
  await fit(page, { sm: 'MD' });
  await expect(failure(page)).toContainText('summary measure MD does not apply to events/n arms: choose OR, RR, RD.');
  // Contrast rows left in the box after switching to arm input are refused by field count, with line numbers.
  await fit(page, { sm: 'OR', src: DEFAULT });
  await expect(failure(page)).toContainText('line 1: expected 5 comma-separated fields, found 6');
});

test('arm-level mean/sd/n input: MD, and SMD under UMIE', async ({ page }) => {
  await open(page);
  await page.locator('#f-input').selectOption('arm-continuous');
  await expect(page.locator('#src-format')).toContainText('studyId, treatment, mean, sd, n, covariate');
  await fit(page, { src: ARM_CONTINUOUS, sm: 'MD', ref: 'Placebo' });
  await expect(card(page, 'Arm input')).toHaveText('MD, 17 arms');
  expect(await tableRows(page, 'beta')).toEqual([
    ['Drug-B vs Placebo', '-1.4277', '0.2504', '-1.918, -0.937'],
    ['New drug vs Placebo', '-2.2222', '0.2794', '-2.770, -1.675']]);
  await fit(page, { sm: 'SMD', model: 'umie' });
  await expect(card(page, 'Arm input')).toHaveText('SMD, 17 arms');
  expect(await tableRows(page, 'beta')).toEqual([
    ['Drug-B vs Placebo', '-0.9256', '0.7999', '-2.493, 0.642'],
    ['New drug vs Placebo', '-0.9661', '0.6889', '-2.316, 0.384']]);
  await expect(page.locator('#pred thead th')).toHaveText(['Covariate', 'New drug vs Drug-B', 'Placebo vs Drug-B', 'Placebo vs New drug']);
  await fit(page, { sm: 'OR' });
  await expect(failure(page)).toContainText('summary measure OR does not apply to mean/sd/n arms: choose MD, SMD.');
});

test('prediction values: sorted, flagged when extrapolated, blank means the covariate mean, bad tokens refused', async ({ page }) => {
  await open(page);
  await fit(page, { predict: '70, 50, 45' });
  expect((await tableRows(page, 'pred')).map((r) => r[0])).toEqual(['45.00', '50.00', '70.00']);
  await expect(page.locator('#summary')).not.toContainText('extrapolations');
  await fit(page, { predict: '30, 80' });
  await expect(page.locator('#summary')).toContainText('Predictions at 30, 80 are outside the observed covariate range (45 to 70): extrapolations.');
  await fit(page, { predict: '' });
  expect(await tableRows(page, 'pred')).toEqual([['58.00', '-0.322 (-0.408, -0.236)', '-0.483 (-0.601, -0.365)']]);
  for (const [text, token] of [['50; 60', '50; 60'], ['50, sixty', 'sixty'], ['50, 60,', '']]) {
    await fit(page, { predict: text });
    await expect(failure(page)).toContainText(`prediction covariate values must be numbers separated by commas ('${token}' is not)`);
    await expect(page.locator('#pred tbody tr')).toHaveCount(0);
  }
  await fit(page, { predict: '1e300' });
  await expect(failure(page)).toContainText('non-finite values');
});

test('one prediction value is still drawn: a marker with its interval for each comparison, one x tick', async ({ page }) => {
  await open(page);
  await fit(page, { predict: '58' });
  expect(await tableRows(page, 'pred')).toEqual([['58.00', '-0.322 (-0.408, -0.236)', '-0.483 (-0.601, -0.365)']]);
  const svg = page.locator('#plot-host');
  await expect(svg.locator('circle')).toHaveCount(2);
  const xTicks = await svg.locator('text').evaluateAll((ts) => ts.map((t) => t.textContent).filter((s) => s === '58.0'));
  expect(xTicks).toHaveLength(1);
});

test('exports: JSON, CSV, Markdown and the reports carry the numbers, labels and options on screen', async ({ page }) => {
  await open(page);
  await fit(page, { src: NAMED, ref: 'Placebo', method: 'ML', predict: '50, 60' });
  const beta = await tableRows(page, 'beta'), gamma = await tableRows(page, 'gamma'), pred = await tableRows(page, 'pred');
  const json = await download(page, exportBar(page).locator('[data-action="json"]'));
  expect(json.name).toBe('nma-meta-reg.json');
  const j = JSON.parse(json.buf.toString('utf8'));
  expect(j.method).toBe('ML');
  expect(j.reference).toBe('Placebo');
  expect(j.treatments).toEqual(['Placebo', 'Drug-B', 'New drug']);
  expect(String(j.n)).toBe(await card(page, 'n rows').textContent());
  expect(j.studies).toBe(10);
  expect(j.xMean.toFixed(2)).toBe(await card(page, 'x̄ (covariate mean)').textContent());
  expect(j.tau2.toFixed(4)).toBe(await card(page, 'τ²').textContent());
  expect(`${j.QE.toFixed(3)} (${j.QEdf})`).toBe(await card(page, 'QE (df)').textContent());
  for (const [label, est, se, ci] of beta) {
    const e = j.beta_at_mean[label.replace(' vs Placebo', '')];
    expect([e.estimate.toFixed(4), e.se.toFixed(4), `${e.ci_lo.toFixed(3)}, ${e.ci_hi.toFixed(3)}`]).toEqual([est, se, ci]);
  }
  for (const [label, est, se, ci] of gamma) {
    const e = j.gamma[label.replace(' vs Placebo', '')];
    expect([e.estimate.toFixed(4), e.se.toFixed(4), `${e.ci_lo.toFixed(3)}, ${e.ci_hi.toFixed(3)}`]).toEqual([est, se, ci]);
  }
  expect(j.predictions.map((q) => q.x.toFixed(2))).toEqual(pred.map((r) => r[0]));
  pred.forEach((r, i) => {
    const e = j.predictions[i].perTreatment['Drug-B'];
    expect(`${e.estimate.toFixed(3)} (${e.ci_lo.toFixed(3)}, ${e.ci_hi.toFixed(3)})`).toBe(r[1]);
  });
  // The covariate range of the analysed rows (what the screen calls the observed range) is in the export, and the
  // range of the prediction values is not left to be read as the data's range.
  expect(j.covariateObserved).toEqual({ min: 45, max: 70 });
  expect(j.xRange).toEqual({ min: 50, max: 60 });
  expect(j.xRangeMeaning).toMatch(/prediction/);

  const csv = await download(page, exportBar(page).locator('[data-action="csv"]'));
  expect(csv.name).toBe('nma-meta-reg.csv');
  const kv = new Map(csv.buf.toString('utf8').split('\r\n').slice(1).map((l) => { const i = l.indexOf(','); return [l.slice(0, i), l.slice(i + 1)]; }));
  expect(kv.get('method')).toBe('ML');
  expect(kv.get('reference')).toBe('Placebo');
  expect(Number(kv.get('beta_at_mean.Drug-B.estimate'))).toBe(j.beta_at_mean['Drug-B'].estimate);
  expect(Number(kv.get('gamma.New drug.se'))).toBe(j.gamma['New drug'].se);
  expect(Number(kv.get('covariateObserved.min'))).toBe(45);

  const md = await download(page, exportBar(page).locator('[data-action="md"]'));
  expect(md.name).toBe('nma-meta-reg.md');
  expect(md.buf.toString('utf8')).toContain('| beta_at_mean.New drug.estimate');
  const report = await download(page, exportBar(page).locator('[data-action="report-md"]'));
  expect(report.name).toBe('nma-meta-reg-report.md');
  const rep = report.buf.toString('utf8');
  expect(rep).toContain('# Network meta-regression (treatment × covariate)');
  expect(rep).toContain('## Results');
  expect(rep).toMatch(/\| method\s+\| ML\s+\|/);
  expect(rep).toMatch(/\| reference\s+\| Placebo\s+\|/);
  const txt = await download(page, exportBar(page).locator('[data-action="report-txt"]'));
  expect(txt.name).toBe('nma-meta-reg-report.txt');
  expect(txt.buf.toString('utf8')).toContain(`beta_at_mean.Drug-B.estimate: ${j.beta_at_mean['Drug-B'].estimate}`);

  // Non-default model: the export names it and carries the comparison slopes shown.
  await fit(page, { model: 'umie' });
  const g2 = await tableRows(page, 'gamma');
  const j2 = JSON.parse((await download(page, exportBar(page).locator('[data-action="json"]'))).buf.toString('utf8'));
  expect([j2.model, j2.assumption]).toEqual(['umie', 'independent']);
  expect(Object.keys(j2.gamma)).toEqual(g2.map((r) => r[0]));
  expect(g2.map((r) => r[1])).toEqual(Object.values(j2.gamma).map((e) => e.estimate.toFixed(4)));
});

test('R script download: built from the analysed inputs, options and displayed values', async ({ page }) => {
  await open(page);
  await fit(page, { src: NAMED, ref: 'New drug', method: 'ML' });
  const r = await download(page, page.locator('#btn-rscript'));
  expect(r.name).toBe('nma-meta-reg-check.R');
  const s = r.buf.toString('utf8');
  expect(s).toContain('trts <- c("New drug", "Drug-B", "Placebo")   # page order, reference first');
  expect(s).toContain('ref <- trts[1]; method <- "ML"');
  expect(s).toContain('trtA = c("Placebo", "Placebo", "Placebo", "Placebo", "Placebo", "Placebo", "Placebo", "Drug-B", "Drug-B", "Placebo")');
  expect(s).toContain('yi   = c(-0.3, -0.25, -0.4, -0.35, -0.45, -0.5, -0.48, -0.15, -0.2, -0.32)');
  expect(s).toContain('x    = c(50, 55, 45, 65, 50, 60, 70, 55, 60, 70)');
  expect(s).toContain('netmetareg(net, covar = covariate, method.tau = method, reference.group = code[[ref]], consistency = TRUE, assumption = "independent")');
  expect(s).toContain('xpred <- c(40, 50, 60, 70)');
  // The page value passed to R for the first effect is the one displayed (4 dp).
  const m = /chk\("beta at x-bar Drug-B vs New drug estimate", (-?[\d.e-]+),/.exec(s);
  expect(Number(m[1]).toFixed(4)).toBe((await tableRows(page, 'beta'))[0][1]);
  await expect(page.locator('#rcheck-status')).toContainText('Downloaded nma-meta-reg-check.R');
  // Non-default model and arm input reach the script too.
  await fit(page, { model: 'umie', assumption: 'common' });
  const s2 = (await download(page, page.locator('#btn-rscript'))).buf.toString('utf8');
  expect(s2).toContain('umie <- TRUE; assumption <- "common"');
  expect(s2).toContain('netmetareg(consistency = FALSE, assumption = "common")');
});

test('stale state: editing any input withdraws the fit, its plot, its exports and the R check', async ({ page }) => {
  await open(page);
  const edits = [
    ['src', (l) => l.fill(NAMED)], ['f-ref', (l) => l.fill('B')], ['f-method', (l) => l.selectOption('ML')],
    ['f-predict', (l) => l.fill('50')], ['f-model', (l) => l.selectOption('umie')], ['f-assumption', (l) => l.selectOption('common')],
    ['f-sm', (l) => l.selectOption('RR')], ['f-input', (l) => l.selectOption('arm-binary')],
  ];
  for (const [id, act] of edits) {
    await page.locator('#f-input').selectOption('contrast');
    await page.locator('#src').fill(DEFAULT);
    await page.locator('#f-ref').fill('A');
    await fitButton(page).click();
    await expect(page.locator('#beta tbody tr')).toHaveCount(2);
    await expect(page.locator('#btn-rscript')).toBeEnabled();
    await act(page.locator('#' + id));
    await expect(page.locator('#summary'), id).toHaveText('Inputs changed: press Fit network meta-regression.');
    for (const t of ['beta', 'gamma', 'pred']) await expect(page.locator(`#${t} tbody tr`), id).toHaveCount(0);
    await expect(page.locator('#pred thead th')).toHaveText(['Covariate']);
    await expect(page.locator('#plot-host > *')).toHaveCount(0);
    await expect(page.locator('#btn-rscript')).toBeDisabled();
    await expect(page.locator('#btn-verify-r')).toBeDisabled();
    await expect(page.locator('#rcheck-status')).toHaveText('Run an analysis first: there is nothing to check in R yet.');
  }
  const json = await download(page, exportBar(page).locator('[data-action="json"]'));
  expect(JSON.parse(json.buf.toString('utf8'))).toEqual({});
  const report = await download(page, exportBar(page).locator('[data-action="report-md"]'));
  expect(report.buf.toString('utf8')).toContain('No results yet');
});

test('pasted data in other layouts: refused with the line and reason, or read to the same numbers', async ({ page }) => {
  await open(page);
  const refused = [
    ['decimal commas', DEFAULT.replace(/(\d)\.(\d)/g, '$1,$2'), 'line 1: expected 6 comma-separated fields, found 8'],
    ['semicolons', DEFAULT.replace(/, /g, '; '), 'line 1: expected 6 comma-separated fields, found 1'],
    ['tabs', DEFAULT.replace(/, /g, '\t'), 'line 1: expected 6 comma-separated fields, found 1'],
    ['minus sign U+2212', DEFAULT.replace(/-0/g, '−0'), "line 1: yi '−0.30' is not a number"],
    ['header row', 'studyId, trtA, trtB, yi, sei, covariate\n' + DEFAULT, "line 1: yi 'yi' is not a number"],
    ['trailing separator', DEFAULT.replace(/$/gm, ','), 'line 1: expected 6 comma-separated fields, found 7'],
    ['thousands separator', DEFAULT.replace('0.10, 50', '0.10, 1,050'), 'line 1: expected 6 comma-separated fields, found 7'],
    ['numeric prefix', DEFAULT.replace('-0.30', '-0.30oops'), "line 1: yi '-0.30oops' is not a number"],
    ['empty label', DEFAULT.replace('S02, A,', 'S02, ,'), 'line 2: empty study or treatment label'],
  ];
  for (const [name, text, message] of refused) {
    await fit(page, { src: text });
    await expect(failure(page), name).toContainText('input refused');
    await expect(failure(page), name).toContainText(message);
    await expect(page.locator('#beta tbody tr'), name).toHaveCount(0);
    await expect(page.locator('#btn-rscript'), name).toBeDisabled();
  }
  const same = [
    ['BOM and CRLF', '﻿' + DEFAULT.replace(/\n/g, '\r\n')],
    ['non-breaking spaces', DEFAULT.replace(/, /g, ', ')],
    ['blank lines and a comment', '# my data\n\n' + DEFAULT.split('\n').join('\n\n') + '\n\n'],
    ['no spaces', DEFAULT.replace(/, /g, ',')],
  ];
  for (const [name, text] of same) {
    await fit(page, { src: text });
    await expect(card(page, 'n rows'), name).toHaveText('10');
    expect((await tableRows(page, 'beta'))[0], name).toEqual(['B vs A', '-0.3217', '0.0439', '-0.408, -0.236']);
  }
});

test('edge cases: rows without a usable value are counted, impossible networks are refused', async ({ page }) => {
  await open(page);
  for (const [name, text] of [['SE zero', DEFAULT.replace('0.10, 50', '0, 50')], ['negative SE', DEFAULT.replace('0.10, 50', '-0.10, 50')],
    ['NA effect', DEFAULT.replace('-0.30, 0.10', 'NA, 0.10')], ['blank covariate', DEFAULT.replace('0.10, 50', '0.10, ')]]) {
    await fit(page, { src: text });
    await expect(card(page, 'Invalid rows excluded'), name).toHaveText('1');
    await expect(card(page, 'n rows'), name).toHaveText('9');
    // The nine remaining rows: netmetareg gives -0.3283 (SE 0.0489) for B vs A at their mean covariate.
    expect((await tableRows(page, 'beta'))[0], name).toEqual(['B vs A', '-0.3283', '0.0489', '-0.424, -0.233']);
  }
  await fit(page, { src: DEFAULT + '\nS11, A, A, 0.1, 0.1, 50' });
  await expect(card(page, 'Invalid rows excluded')).toHaveText('1');
  await expect(card(page, 'n rows')).toHaveText('10');
  const refused = [
    ['one study', DEFAULT.split('\n')[0], 'Insufficient variation in observed covariate values'],
    ['constant covariate', DEFAULT.replace(/, \d\d$/gm, ', 50'), 'Insufficient variation in observed covariate values'],
    ['repeated row', DEFAULT + '\n' + DEFAULT.split('\n')[0], "Study 'S01' has a wrong number of comparisons: 2 treatments need 1 contrasts, 2 supplied"],
    ['three-arm study with two contrasts', DEFAULT + '\nS11, A, B, 0.10, 0.20, 62\nS11, A, C, -0.20, 0.21, 62', "Study 'S11' has a wrong number of comparisons: 3 treatments need 3 contrasts, 2 supplied"],
    ['inconsistent three-arm study', DEFAULT + '\nS11, A, B, 0.10, 0.20, 62\nS11, A, C, -0.20, 0.21, 62\nS11, B, C, 0.30, 0.22, 62', "Study 'S11' has inconsistent treatment estimates"],
    ['disconnected network', DEFAULT + '\nS11, D, E, 0.1, 0.1, 50\nS12, D, E, 0.2, 0.1, 60', 'network is disconnected: 2 sub-networks'],
    ['label differing only in case', DEFAULT.replace('S10, A, B', 'S10, a, B'), 'not identifiable from these data'],
  ];
  for (const [name, text, message] of refused) {
    await fit(page, { src: text });
    await expect(failure(page), name).toContainText(message);
    await expect(page.locator('#beta tbody tr'), name).toHaveCount(0);
    await expect(page.locator('#plot-host > *'), name).toHaveCount(0);
  }
  // Saturated fit (4 rows, 4 parameters): shown with QE 0 on 0 df, as netmetareg gives it.
  const L = DEFAULT.split('\n');
  await fit(page, { src: [L[0], L[1], L[4], L[5]].join('\n') });
  await expect(card(page, 'QE (df)')).toHaveText('0.000 (0)');
  expect((await tableRows(page, 'beta'))[0]).toEqual(['B vs A', '-0.2625', '0.0934', '-0.446, -0.079']);
});

test('prediction plot: every legend label is inside the picture, markup in a label is shown as text', async ({ page }) => {
  await open(page);
  const long = rename(DEFAULT, { A: 'Placebo (standard care)', B: 'Dapagliflozin 10 mg once-daily', C: 'Empagliflozin 25 mg + metformin' });
  for (const [text, ref, labels] of [
    [NAMED, 'Placebo', ['Drug-B vs Placebo', 'New drug vs Placebo']],
    [long, 'Placebo (standard care)', ['Dapagliflozin 10 mg once-daily vs Placebo (standard care)', 'Empagliflozin 25 mg + metformin vs Placebo (standard care)']]]) {
    await fit(page, { src: text, ref });
    const svg = page.locator('#plot-host');
    await expect(svg.locator('polyline')).toHaveCount(2);
    await expect(svg.locator('polygon')).toHaveCount(2);
    const box = await svg.evaluate((el) => {
      const [x0, , w] = el.getAttribute('viewBox').split(/\s+/).map(Number);
      return { x0, x1: x0 + w, texts: [...el.querySelectorAll('text')].map((t) => { const b = t.getBBox(); return { s: t.textContent, x0: b.x, x1: b.x + b.width }; }) };
    });
    for (const label of labels) {
      const t = box.texts.find((q) => q.s === label);
      expect(t, label).toBeTruthy();
      expect(t.x1, `${label}: right edge ${t.x1} within viewBox ${box.x1}`).toBeLessThanOrEqual(box.x1);
      expect(t.x0).toBeGreaterThanOrEqual(box.x0);
    }
  }
  // A label typed with markup is shown as text.
  await fit(page, { src: DEFAULT.replace(/ B,/g, ' <b>B</b>,'), ref: 'A' });
  expect((await tableRows(page, 'beta'))[0][0]).toBe('<b>B</b> vs A');
  await expect(page.locator('#beta tbody b')).toHaveCount(0);
});

test('prediction plot with seven treatments: no two curves share both colour and dash pattern', async ({ page }) => {
  await open(page);
  const seven = DEFAULT + '\nS11, A, D, -0.1, 0.1, 50\nS12, A, D, -0.2, 0.1, 60\nS13, A, E, -0.1, 0.1, 50\nS14, A, E, -0.2, 0.1, 62' +
    '\nS15, A, F, -0.1, 0.1, 50\nS16, A, F, -0.2, 0.1, 64\nS17, A, G, -0.1, 0.1, 50\nS18, A, G, -0.25, 0.1, 66';
  await fit(page, { src: seven, ref: 'A' });
  await expect(card(page, 'Treatments')).toHaveText('7');
  const styles = await page.locator('#plot-host polyline').evaluateAll((ls) => ls.map((l) => l.getAttribute('stroke') + '|' + (l.getAttribute('stroke-dasharray') || '')));
  expect(styles).toHaveLength(6);
  expect(new Set(styles).size).toBe(6);
  await expect(page.locator('#plot-host text', { hasText: /^G vs A$/ })).toHaveCount(1);
});

test('plot downloads: SVG carries the legend and axis labels on screen; PNG is an image', async ({ page }) => {
  await open(page);
  await fit(page, { src: NAMED, ref: 'Placebo' });
  const svg = await download(page, page.locator('.alm-xbar [data-xfmt="svg"]'));
  expect(svg.name).toBe('nma-meta-reg-plot-host.svg');
  const s = svg.buf.toString('utf8');
  for (const label of ['Drug-B vs Placebo', 'New drug vs Placebo', 'Effect (β̂ vs Placebo)', 'Covariate']) expect(s).toContain(label);
  expect((s.match(/<polyline/g) || []).length).toBe(2);
  const png = await download(page, page.locator('.alm-xbar [data-xfmt="png"]'));
  expect(png.name).toBe('nma-meta-reg-plot-host.png');
  expect(png.buf.subarray(1, 4).toString('latin1')).toBe('PNG');
  expect(png.buf.length).toBeGreaterThan(5000);
});

test('saved draft: Restore brings the inputs back and shows no fit until Fit is pressed', async ({ page }) => {
  await open(page);
  await fit(page, { src: NAMED, ref: 'Placebo', method: 'ML', model: 'umie', predict: '50, 60' });
  const before = await page.locator('#summary').textContent();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('alm-autosave:nma-meta-reg') || '')).toContain('New drug');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('alm-autosave:nma-meta-reg') || '')).toContain('50, 60');
  await page.reload();
  await expect(page.locator('#btn-rscript')).toBeVisible();
  // The reloaded page shows the built-in example until the draft is restored.
  await expect(card(page, 'Reference')).toHaveText('A');
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(page.locator('#f-method')).toHaveValue('ML');
  await expect(page.locator('#f-model')).toHaveValue('umie');
  await expect(page.locator('#f-ref')).toHaveValue('Placebo');
  await expect(page.locator('#f-predict')).toHaveValue('50, 60');
  await expect(page.locator('#src')).toHaveValue(NAMED);
  await expect(page.locator('#summary')).toHaveText('Inputs changed: press Fit network meta-regression.');
  await expect(page.locator('#beta tbody tr')).toHaveCount(0);
  await fitButton(page).click();
  await expect(page.locator('#summary')).toHaveText(before);
});

// The same wording in every browser, without waiting for a live R session: the page's R runner is replaced by one
// that returns what R printed in the live run below (netmeta 3.4-0, UMIE). Only the runner is replaced; the click,
// the verdict logic and the output box are the page's own.
test('Verify in R (WebR): the verdict for an R error says the check did not complete (R output supplied)', async ({ page }) => {
  await open(page);
  await fit(page, { model: 'umie' });
  await page.evaluate(() => {
    window.AlmWebR = { runR: async () => ({ ok: true, versions: { R: 'R version 4.5.1', netmeta: '3.4-0' },
      stdout: "R ERROR: invalid subscript type 'list'\nMISMATCH 0/0 (R did not complete the check)\n" }) };
  });
  await page.getByRole('button', { name: 'Verify in R (WebR)' }).click();
  const verdict = page.locator('#rcheck-verdict');
  await expect(verdict).toContainText('did not complete the check');
  const text = await verdict.textContent();
  expect(text).not.toMatch(/^R \(WebR\): MISMATCH/);
  expect(text).toContain("invalid subscript type 'list'");
  expect(text).toMatch(/not a disagreement/);
  expect(text).toContain('netmeta 3.4-0');
  await expect(page.locator('#rcheck-out')).toBeVisible();
});

// Live R session. Chromium only: in the CI Firefox job the WebR session had not finished after 6 minutes (run
// 49645271291), and it is not known whether it is slow or stuck there, so the live check is not asserted outside
// Chromium. The test above covers the verdict wording in all three browsers.
test('Verify in R (WebR): an R error is reported as an unfinished check, not as a disagreement', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'live WebR session is only run in Chromium (see comment above)');
  test.setTimeout(420_000);
  await open(page);
  await fit(page, { model: 'umie' });
  await page.getByRole('button', { name: 'Verify in R (WebR)' }).click();
  const verdict = page.locator('#rcheck-verdict');
  await expect(verdict).not.toHaveText('', { timeout: 360_000 });
  const text = await verdict.textContent();
  test.skip(/^(R was not run|WebR could not be loaded)/.test(text), 'WebR is not available in this browser run: ' + text);
  const out = await page.locator('#rcheck-out').textContent();
  if (/R ERROR:/.test(out)) {
    // netmeta 3.4-0 in this site's WebR stops inside netmetareg(consistency = FALSE): nothing was compared.
    expect(text).not.toMatch(/^R \(WebR\): MISMATCH/);
    expect(text).toContain('did not complete the check');
    expect(text).toContain("invalid subscript type 'list'");
    expect(text).toMatch(/not a disagreement/);
    await expect(page.locator('#rcheck-out')).toBeVisible();
  } else {
    expect(text).toMatch(/^R \(WebR\): MATCH \d+\/\d+$/);
  }
});

test('keyboard and page errors: every control is reachable and used without an error', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errors.push(m.text()); });
  await open(page);
  // Keyboard only: tab from the data box through the options to the Fit button, changing two of them on the way.
  await page.locator('#src').focus();
  const order = [];
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('Tab');
    order.push(await page.evaluate(() => document.activeElement.id));
  }
  // f-macov (multi-arm contrast covariance) sits between the assumption and the reference.
  expect(order).toEqual(['f-input', 'f-sm', 'f-model', 'f-assumption', 'f-macov', 'f-ref', 'f-method', 'f-predict', 'btn-run']);
  await page.locator('#f-predict').focus();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('55');
  await expect(page.locator('#summary')).toHaveText('Inputs changed: press Fit network meta-regression.');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  expect((await tableRows(page, 'pred')).map((r) => r[0])).toEqual(['55.00']);
  // Every option value, each followed by a fit.
  for (const method of ['ML', 'FE', 'REML']) for (const model of ['umie', 'consistency']) for (const assumption of ['common', 'independent']) {
    await fit(page, { method, model, assumption, predict: '40, 50, 60, 70' });
    await expect(card(page, 'Method')).toHaveText(method);
  }
  for (const sm of ['OR', 'RR', 'RD']) { await fit(page, { input: 'arm-binary', src: ARM_BINARY, sm, ref: '' }); await expect(card(page, 'Arm input')).toContainText(sm); }
  for (const sm of ['MD', 'SMD']) { await fit(page, { input: 'arm-continuous', src: ARM_CONTINUOUS, sm, ref: '' }); await expect(card(page, 'Arm input')).toContainText(sm); }
  await fit(page, { input: 'contrast', src: 'not data', ref: '' });
  await expect(failure(page)).toBeVisible();
  await fit(page, { src: HET, ref: 'C' });
  for (const a of ['report-md', 'report-txt', 'json', 'csv', 'md']) await download(page, exportBar(page).locator(`[data-action="${a}"]`));
  for (const f of ['svg', 'png', 'jpg']) await download(page, page.locator(`.alm-xbar [data-xfmt="${f}"]`));
  await download(page, page.locator('#btn-rscript'));
  await page.getByRole('button', { name: /Cite as/ }).click();
  await expect(page.locator('#alm-cite-overlay')).toContainText('Cooper NJ');
  await page.locator('#alm-cite-close').click();
  await expect(page.locator('#alm-cite-overlay')).toHaveCount(0);
  expect(errors).toEqual([]);
});
