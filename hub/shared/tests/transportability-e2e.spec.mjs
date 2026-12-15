// transportability end-to-end workflow suite: every control on the page, driven only by real user events
// (typing, clicks, keyboard, checkboxes), with every download (result JSON, R script) read back and compared
// with what the page shows. No validation hooks (__almTransport, __lastTransport) are called to produce results.
//
// Reference numbers are R 4.5.1 / metafor 4.8-0 values (webR), independent of the page's exported script:
//   f <- rma(yi, sei = sei, mods = ~ x, method = "PM", test = "knha", control = list(tol = 1e-12, maxiter = 1000))
//   predict(f, newmods = <target>), coef(f)[2], f$pval[2], f$tau2; weighted mean x = sum(w x) / sum(w), w = 1 / (sei^2 + tau2).
// (At the Paule-Mandel tau^2 > 0 the Knapp-Hartung scale is exactly 1, so metafor's test = "knha" is the page's
// floored interval.) The page's own transportability-check.R was also run in webR on both datasets: MATCH 14/14
// (linear scale) and MATCH 21/21 (log scale).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

// built-in example (8 GLP-1 trials, modifier baseline BMI)
const EX = {
  t31: { est: -1.737825, lo: -8.118020, hi: 4.642370 },      // predict(f, newmods = 31)
  t45: { est: -20.425951, lo: -30.040525, hi: -10.811377 },  // predict(f, newmods = 45)
  wmean: 36.256780, atMean: { est: -8.754922, lo: -12.134022, hi: -5.375822 },
  arithmeticMean: 36.2625,
  slope: -1.334866, slopeP: 0.019253, tau2: 14.642012, k: 8,
};
// pasted log hazard ratios by mean age, target age 80
const LOGDATA = ['Trial A, -0.36, 0.10, 62', 'Trial B, -0.02, 0.08, 68', 'Trial C, -0.11, 0.12, 74',
  'Trial D, -0.62, 0.15, 58', 'Trial E, -0.05, 0.09, 77', 'Trial F, -0.12, 0.11, 64'].join('\n');
const LG = {
  t80: { est: 1.1004, lo: 0.7519, hi: 1.6103 },              // exp(predict(f, newmods = 80))
  wmean: 67.7706, atMean: { est: 0.8323, lo: 0.6974, hi: 0.9933 },
  shiftRatio: 1.3221, slope: 0.022832, slopeP: 0.083019, tau2: 0.013048,
};
const f3 = (v) => v.toFixed(3);

async function open(page) {
  await page.goto('/transportability/index.html');
  await expect(page.locator('#btn-run')).toBeVisible();
}
async function example(page) {
  await page.locator('#btn-example').click();
  await expect(page.locator('#result .big')).toBeVisible();
}
async function download(page, locator) {
  const [d] = await Promise.all([page.waitForEvent('download'), locator.click()]);
  return { name: d.suggestedFilename(), text: readFileSync(await d.path(), 'utf8') };
}
const quantity = (page, starts) => page.locator('#result table tr').filter({ has: page.locator('td:first-child', { hasText: starts }) }).locator('td').nth(1);

test.describe.configure({ timeout: 120_000 });

test('built-in example: transported effect, interval, slope and tau² equal metafor (PM, Knapp-Hartung)', async ({ page }) => {
  await open(page);
  await example(page);
  await expect(page.locator('#f-target')).toHaveValue('31');
  await expect(page.locator('#f-modname')).toHaveValue('baseline BMI');
  await expect(page.locator('#result .out .hint').first()).toHaveText('Transported to baseline BMI = 31');
  await expect(page.locator('#result .big')).toHaveText(f3(EX.t31.est));
  await expect(page.locator('#result .out')).toContainText(`95% CI ${f3(EX.t31.lo)} to ${f3(EX.t31.hi)}`);
  await expect(page.locator('#result .out .badge')).toHaveText('includes the null');
  await expect(quantity(page, 'Effect at the trials')).toHaveText(`${f3(EX.atMean.est)} [${f3(EX.atMean.lo)}, ${f3(EX.atMean.hi)}]`);
  await expect(quantity(page, 'Transport shift')).toHaveText('+' + f3(EX.t31.est - EX.atMean.est));
  await expect(quantity(page, 'Effect-modification slope')).toContainText(`${EX.slope.toFixed(4)} (p=${EX.slopeP.toFixed(3)})`);
  await expect(quantity(page, 'Residual heterogeneity')).toHaveText(`${EX.tau2.toFixed(4)} · HKSJ q=1.00 · k=${EX.k}`);
  await expect(quantity(page, 'Unmeasured-modifier sensitivity')).toHaveText('transported CI already includes the null');
});

test('target population: a new x* moves the estimate, the null badge, the sensitivity row and the extrapolation warning', async ({ page }) => {
  await open(page);
  await example(page);
  await expect(page.locator('#result')).not.toContainText('outside the trials');
  await page.locator('#f-target').fill('45');
  await expect(page.locator('#result .out .hint').first()).toHaveText('Transported to baseline BMI = 45');
  await expect(page.locator('#result .big')).toHaveText(f3(EX.t45.est));
  await expect(page.locator('#result .out')).toContainText(`95% CI ${f3(EX.t45.lo)} to ${f3(EX.t45.hi)}`);
  await expect(page.locator('#result .out .badge')).toHaveText('excludes the null');
  await expect(quantity(page, 'Unmeasured-modifier sensitivity')).toContainText(`an unmeasured shift of ${f3(Math.abs(EX.t45.hi))}`);
  await expect(page.locator('#result')).toContainText("x* = 45 is outside the trials' modifier range (30.5 to 41)");
  // the effect at the trials' own mean does not depend on the target
  await expect(quantity(page, 'Effect at the trials')).toHaveText(`${f3(EX.atMean.est)} [${f3(EX.atMean.lo)}, ${f3(EX.atMean.hi)}]`);
  // the plot follows: target caption and marker
  await expect(page.locator('#plot svg text').filter({ hasText: 'target 45' })).toHaveCount(1);
});

test('the "trials\' mean" row says it is the precision-weighted mean of the modifier', async ({ page }) => {
  await open(page);
  await example(page);
  // FAULT (before the fix): "Effect at the trials' mean modifier (36.3)". The value is sum(w x) / sum(w) with
  // w = 1 / (SE² + tau²) (36.2568 here; the plain mean of the column is 36.2625), and the transport shift is measured from it.
  const label = page.locator('#result table tr td:first-child').filter({ hasText: 'Effect at the trials' });
  await expect(label).toContainText('weighted mean modifier');
  await expect(label).toContainText(`(${EX.wmean.toFixed(1)})`);
  // a dataset where the two means differ in the first decimal: weighted approximately 1.0036, arithmetic 4.0
  await page.locator('#f-data').fill('Big, 0.10, 0.01, 1\nSmall-1, 0.30, 0.50, 5\nSmall-2, 0.50, 0.50, 6');
  await page.locator('#f-target').fill('3');
  await expect(label).toContainText('weighted mean modifier (1.0)');
});

test('effect-modifier plot: one point per trial, numbered axes, an axis title and the target marker', async ({ page }) => {
  await open(page);
  await example(page);
  const svg = page.locator('#plot svg');
  await expect(svg.locator('circle')).toHaveCount(EX.k + 1);        // 8 trials + the transported estimate
  // FAULT (before the fix): the plot had no number on either axis and no y-axis title, so no value could be read from it.
  await expect(svg.locator('text.ytitle')).toHaveText('Effect (analysis scale)');
  const yt = (await svg.locator('text.ytick').allTextContents()).map(Number);
  const xt = (await svg.locator('text.xtick').allTextContents()).map(Number);
  expect(yt).toContain(0);                                           // the dashed null line is labelled
  expect(Math.min(...yt)).toBeCloseTo(-17.8, 5);                      // lowest trial effect
  expect(Math.max(...yt)).toBeCloseTo(4.64, 2);                       // upper limit of the transported interval
  expect(xt).toEqual([30.5, 41]);                                     // the trials' modifier range
  // tick labels sit where the values are drawn
  const geom = await svg.evaluate((s) => {
    const y = (sel) => +s.querySelector(sel).getAttribute('y');
    const t = [...s.querySelectorAll('text.ytick')].find(e => e.textContent === '0');
    const nullLine = [...s.querySelectorAll('line')].find(l => l.getAttribute('stroke-dasharray') === '3 3');
    return { zeroTick: +t.getAttribute('y'), nullY: +nullLine.getAttribute('y1') };
  });
  expect(Math.abs(geom.zeroTick - geom.nullY)).toBeLessThan(5);
  // the data table under the plot lists the same trials
  await page.locator('#plot summary').click();
  await expect(page.locator('#plot table tbody tr')).toHaveCount(EX.k);
  await expect(page.locator('#plot table thead th').nth(1)).toHaveText('baseline BMI');
  await expect(page.locator('#plot table tbody tr').first()).toHaveText(/STEP-1 semaglutide\s*37.9\s*-12.4\s*0.6/);
});

test('log-scale toggle: results are back-transformed, and the rows that stay on the log scale say so (pasted hazard ratios)', async ({ page }) => {
  await open(page);
  await page.locator('#f-data').fill(LOGDATA);
  await page.locator('#f-target').fill('80');
  await page.locator('#f-modname').fill('mean age');
  await page.locator('#f-log').check();
  await expect(page.locator('#result .big')).toHaveText(LG.t80.est.toFixed(3));
  await expect(page.locator('#result .out')).toContainText(`95% CI ${LG.t80.lo.toFixed(3)} to ${LG.t80.hi.toFixed(3)}`);
  await expect(quantity(page, 'Effect at the trials')).toHaveText(`${LG.atMean.est.toFixed(3)} [${LG.atMean.lo.toFixed(3)}, ${LG.atMean.hi.toFixed(3)}]`);
  await expect(quantity(page, 'Transport shift')).toHaveText('×' + LG.shiftRatio.toFixed(3));
  await expect(quantity(page, 'Effect-modification slope')).toContainText(`${LG.slope.toFixed(4)} (p=${LG.slopeP.toFixed(3)})`);
  await expect(quantity(page, 'Residual heterogeneity')).toContainText(LG.tau2.toFixed(4));
  // FAULT (before the fix): with the toggle on, the slope and tau² rows kept log-scale numbers beside back-transformed
  // ratios with nothing to say so.
  await expect(page.locator('#result table tr td:first-child').filter({ hasText: 'Effect-modification slope' })).toContainText('log scale');
  await expect(page.locator('#result table tr td:first-child').filter({ hasText: 'Residual heterogeneity' })).toContainText('log scale');
  await expect(page.locator('#plot svg text.ytitle')).toHaveText('Effect (log ratio)');
  await expect(page.locator('#plot .hint').first()).toContainText('log ratios');
  // off again: the same fit on the analysis scale
  await page.locator('#f-log').uncheck();
  await expect(page.locator('#result .big')).toHaveText('0.096');                      // predict(f, newmods = 80)$pred = 0.095661
  await expect(page.locator('#result table tr td:first-child').filter({ hasText: 'Effect-modification slope' })).not.toContainText('log scale');
});

test('export and R status lines never describe an earlier state of the page', async ({ page }) => {
  await open(page);
  await page.locator('#btn-json').click();
  await page.locator('#btn-rscript').click();
  await expect(page.locator('#export-status')).toHaveText('Run a valid analysis before exporting.');
  await expect(page.locator('#r-status')).toContainText('Run the analysis first');
  // FAULT (before the fix): both refusals stayed on screen beside a valid analysis ...
  await example(page);
  await expect(page.locator('#export-status')).toHaveText('');
  await expect(page.locator('#r-status')).toHaveText('');
  await download(page, page.locator('#btn-json'));
  await download(page, page.locator('#btn-rscript'));
  await expect(page.locator('#export-status')).toContainText('Downloaded');
  await expect(page.locator('#r-status')).toContainText('Downloaded transportability-check.R');
  // ... and "Downloaded ..." stayed beside a refused input, and beside a later analysis the files do not contain.
  await page.locator('#f-target').fill('');
  await expect(page.locator('#result')).toContainText('Enter the target modifier value');
  await expect(page.locator('#export-status')).toHaveText('');
  await expect(page.locator('#r-status')).toHaveText('');
});

test('result JSON: analysed inputs and the full result, equal to the screen', async ({ page }) => {
  await open(page);
  await example(page);
  await page.locator('#f-target').fill('45');
  await page.locator('#f-modname').fill('BMI (kg/m²)');
  const { name, text } = await download(page, page.locator('#btn-json'));
  expect(name).toBe('transportability-result.json');
  const j = JSON.parse(text);
  expect(j.schema).toBe('allmeta-transportability-v1');
  expect(j.input).toMatchObject({ target: 45, log: false, modname: 'BMI (kg/m²)' });
  expect(j.input.studies).toHaveLength(EX.k);
  expect(j.input.studies[0]).toEqual({ label: 'STEP-1 semaglutide', est: -12.4, se: 0.6, x: 37.9 });
  expect(j.result.k).toBe(EX.k);
  await expect(page.locator('#result .big')).toHaveText(j.result.transported.est.toFixed(3));
  await expect(page.locator('#result .out')).toContainText(`95% CI ${j.result.transported.ciLo.toFixed(3)} to ${j.result.transported.ciHi.toFixed(3)}`);
  await expect(quantity(page, 'Effect-modification slope')).toContainText(j.result.slope.est.toFixed(4));
  await expect(quantity(page, 'Residual heterogeneity')).toContainText(j.result.tau2.toFixed(4));
  expect(j.result.transported.est).toBeCloseTo(EX.t45.est, 5);
  expect(j.result.trialMean).toBeCloseTo(EX.wmean, 5);
  expect(j.rVerification).toBeNull();
  // nothing is exported for a refused input
  await page.locator('#f-data').fill('only, 0.1, 0.1, 1');
  await page.locator('#btn-json').click();
  await expect(page.locator('#export-status')).toHaveText('Run a valid analysis before exporting.');
});

test('R script download: the analysed trials, target and scale, and the page values it will be compared with', async ({ page }) => {
  await open(page);
  await page.locator('#f-data').fill(LOGDATA);
  await page.locator('#f-target').fill('80');
  await page.locator('#f-modname').fill('mean age');
  await page.locator('#f-log').check();
  const { name, text } = await download(page, page.locator('#btn-rscript'));
  expect(name).toBe('transportability-check.R');
  expect(text).toContain('yi    = c(-0.36, -0.02, -0.11, -0.62, -0.05, -0.12)');
  expect(text).toContain('sei   = c(0.1, 0.08, 0.12, 0.15, 0.09, 0.11)');
  expect(text).toContain('x     = c(62, 68, 74, 58, 77, 64)');
  expect(text).toContain('target <- 80   # mean age');
  expect(text).toContain('log_scale <- TRUE');
  expect(text).toContain('method = "PM"');
  const page_est = Number(text.match(/trans_est = ([-\d.e]+)/)[1]);
  expect(Math.exp(page_est)).toBeCloseTo(LG.t80.est, 4);
  await expect(page.locator('#result .big')).toHaveText(Math.exp(page_est).toFixed(3));
  expect(Number(text.match(/tau2 = ([-\d.e]+)/)[1])).toBeCloseTo(LG.tau2, 6);
  expect(Number(text.match(/slope_p = ([-\d.e]+)/)[1])).toBeCloseTo(LG.slopeP, 6);
});

test('Verify in R (WebR): the bundled R reproduces the page, and an edit clears the verdict', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'the bundled webR run is exercised once, in Chromium');
  test.setTimeout(240_000);
  await open(page);
  await example(page);
  await page.locator('#btn-webr').click();
  await expect(page.locator('#r-status')).toContainText(/^MATCH 14\/14/, { timeout: 180_000 });
  await expect(page.locator('#r-out')).toContainText('transported effect');
  const { text } = await download(page, page.locator('#btn-json'));
  expect(JSON.parse(text).rVerification.line).toBe('MATCH 14/14');
  await page.locator('#f-target').fill('33');
  await expect(page.locator('#r-out')).toBeHidden();
  await expect(page.locator('#r-status')).toContainText('verdict was cleared');
});

test('refusals: decimal commas, tabs, Unicode minus, header rows, zero or negative SE, k < 3 and a constant modifier', async ({ page }) => {
  await open(page);
  await example(page);
  const data = await page.locator('#f-data').inputValue();
  const refused = async (text, msg) => {
    await page.locator('#f-data').fill(text);
    await expect(page.locator('#result')).toContainText(msg);
    await expect(page.locator('#result .big')).toHaveCount(0);
    await expect(page.locator('#plot svg')).toHaveCount(0);     // no plot of the earlier analysis
  };
  await refused(data.replace(/,/g, ';').replace(/\./g, ','), 'Invalid row on line 2, 3, 4, 5, 6, 7, 8, 9');
  await refused(data.replace('-12.4, 0.6', '-12,4, 0,6'), 'Invalid row on line 2 ');
  await refused(data.replace(/, /g, '\t'), 'Invalid row on line 2, 3');
  await refused(data.replace('-12.4', '−12.4'), 'Invalid row on line 2 ');
  await refused('label, effect, SE, modifier\n' + data, 'Invalid row on line 1 ');
  await refused(data.replace('0.6, 37.9', '0, 37.9'), 'Invalid row on line 2 ');
  await refused(data.replace('0.6, 37.9', '-0.6, 37.9'), 'Invalid row on line 2 ');
  await refused(data.replace('37.9', '37.9 kg'), 'Invalid row on line 2 ');
  await refused(data.replace('37.9', '37.9, extra'), 'Invalid row on line 2 ');
  await refused(data.split('\n').slice(0, 3).join('\n'), 'Need ≥3 trials');
  await refused('', 'Need ≥3 trials');
  await refused(data.replace(/, [\d.]+$/gm, ', 30'), 'modifier is constant across studies');
  await refused(data.replace('-12.4', '-1e300'), 'did not give finite estimates');
  await page.locator('#f-data').fill(data);
  for (const bad of ['31,5', '31 kg/m2', '']) {
    await page.locator('#f-target').fill(bad);
    await expect(page.locator('#result')).toContainText('Enter the target modifier value (x*)');
    await expect(page.locator('#plot svg')).toHaveCount(0);
  }
});

test('accepted input variants: comments, blank lines, CRLF, a BOM, repeated labels and k = 3 give a result', async ({ page }) => {
  await open(page);
  await example(page);
  const data = await page.locator('#f-data').inputValue();
  await page.locator('#f-data').fill('﻿' + data.replace(/\n/g, '\r\n\r\n').replace(/^[A-Z][^,\n#]*/gm, 'Same'));
  await expect(page.locator('#result .big')).toHaveText(f3(EX.t31.est));
  await expect(page.locator('#plot svg circle')).toHaveCount(EX.k + 1);
  await page.locator('#f-data').fill(data.split('\n').slice(0, 4).join('\n'));
  await expect(quantity(page, 'Residual heterogeneity')).toContainText('k=3');
  await expect(page.locator('#result')).toContainText('not statistically significant');
  await expect(page.locator('#result')).toContainText("outside the trials' modifier range (37.9 to 38)");
});

test('modifier name is shown as typed (never as markup) in the result, the plot and its table', async ({ page }) => {
  await open(page);
  await example(page);
  await page.locator('#f-modname').fill('<b>BMI</b> & age');
  await expect(page.locator('#result .out .hint').first()).toHaveText('Transported to <b>BMI</b> & age = 31');
  await expect(page.locator('#result b')).toHaveCount(0);
  await expect(page.locator('#plot svg text').filter({ hasText: '<b>BMI</b> & age' })).toHaveCount(1);
  await page.locator('#f-modname').fill('');
  await expect(page.locator('#result .out .hint').first()).toHaveText('Transported to modifier = 31');
});

test('keyboard only: type a target, toggle the scale and run without a mouse', async ({ page }) => {
  await open(page);
  await page.locator('#btn-example').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#result .big')).toHaveText(f3(EX.t31.est));
  await page.locator('#f-data').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#f-log')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#f-target')).toBeFocused();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('45');
  await expect(page.locator('#result .big')).toHaveText(f3(EX.t45.est));
  await page.keyboard.press('Tab');
  await expect(page.locator('#f-modname')).toBeFocused();
  await page.locator('#btn-run').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#result .big')).toHaveText(f3(EX.t45.est));
});

test('no page errors or dialogs while every control is used', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => { errors.push('dialog: ' + d.message()); d.dismiss(); });
  await open(page);
  await page.locator('#btn-run').click();
  await page.locator('#btn-json').click();
  await page.locator('#btn-rscript').click();
  await example(page);
  await page.locator('#f-log').check();
  await page.locator('#f-log').uncheck();
  for (const t of ['45', '-5', '1e2', 'x', '31']) await page.locator('#f-target').fill(t);
  await page.locator('#f-modname').fill('"quoted" <i>name</i>');
  await page.locator('#f-data').fill('<img src=x onerror=alert(1)>, 0.1, 0.1, 1\nB, 0.2, 0.1, 2\nC, 0.4, 0.1, 3\nD, 0.1, 0.2, 4');
  await expect(page.locator('#result .big')).toBeVisible();
  await page.locator('#plot summary').click();
  await expect(page.locator('#plot table tbody tr')).toHaveCount(4);
  await expect(page.locator('#plot img')).toHaveCount(0);
  await download(page, page.locator('#btn-json'));
  await download(page, page.locator('#btn-rscript'));
  await page.locator('#btn-run').click();
  expect(errors).toEqual([]);
});
