import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// Same offline browser harness as nma-dose-workflow-guards.test.mjs.
const require = createRequire(import.meta.url);
const { chromium, expect } = require('@playwright/test');
const root = fileURLToPath(new URL('../../../../', import.meta.url));
let browser;
before(async () => { browser = await chromium.launch({ headless: true }); });
after(async () => { await browser?.close(); });
async function open(t, entry) {
  const context = await browser.newContext();
  t.after(() => context.close());
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://127.0.0.1:8000') return route.abort();
    let file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
    if (!file.startsWith(root) || !existsSync(file)) return route.fulfill({ status: 404, body: '' });
    if (statSync(file).isDirectory()) file = path.join(file, 'index.html');
    const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
    await route.fulfill({ body: readFileSync(file), contentType: types[path.extname(file)] || 'application/octet-stream' });
  });
  await context.addInitScript(() => {
    for (const key of ['nma_wizard_completed', 'nma_tutorial_completed', 'nma-quickstart-dismissed']) localStorage.setItem(key, 'true');
  });
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:8000/nma-dose-response-app/${entry}`);
  await expect(page.locator('#status')).toHaveText('Sample loaded.');
  return page;
}
const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-6, `${label}: ${actual} != ${expected}`);
async function parse(page, csv) {
  await page.locator('#csvInput').fill(csv);
  await page.locator('#parseCsv').click();
}

// Auto reports the exact joint least-squares fit of the structure it selects (#1168/#1170), and the structure, the
// heterogeneity statistics, the unidentified-curve handling and the model-average withholding follow #918's joint model.
// Reference numbers were recomputed independently (numpy normal equations, not the page's code) for the design the page
// selects on the sample: study indicators + one FP(1) term x = (dose + shift) / highest dose per drug, Placebo the
// reference arm (no column), weights 1 / se^2: Q 0.4015653266, residual df 13 - 7 = 6, target effects at dose 10
// 0.4878583086 / 0.4169213583 / 0.4421091278. #1170's earlier figures (0.4193 / 0.3663 / 0.3943, Q 0.2563) were for a
// design with an extra free Placebo level column, which #918 does not fit.
for (const entry of ['index.html', 'index.prod.html', 'nma-studio-standalone.html']) {
  test(`${entry}: Auto refreshes heterogeneity after the joint solve`, async t => {
    const page = await open(t, entry);
    const sample = await page.locator('#csvInput').inputValue();
    await parse(page, sample.split('\n').map((line, i) => {
      if (!i) return line;
      const row = line.split(',');
      row[4] = Number(row[4]) / 5.5;
      return row.join(',');
    }).join('\n'));
    const s = await page.evaluate(() => {
      const s = window._nmaState;
      return { q: s.globalQ, df: s.residualDf, i2: s.globalI2, h2: s.globalH2, tau2: s.globalTau2, tau: s.tau2ByTreatment };
    });
    near(s.q, 12.147351130201967, 'joint lm.wfit Q (numpy)');
    assert.equal(s.df, 6); // 13 rows - 5 study offsets... = 13 - 7 estimated columns
    near(s.i2, 0.5060651548071089, 'I2 = (Q - df) / Q');
    near(s.h2, 2.0245585217003277, 'H2 = Q / df');
    near(s.tau2, 0.0005945362237023835, 'joint REML tau2 (numpy restricted likelihood)');
    for (const t of ['Placebo', 'DrugA', 'DrugB', 'DrugC']) near(s.tau[t], s.tau2, `${t} carries the one joint tau2`);
    await expect(page.locator('#diagI2')).toHaveText('50.6%');
    await expect(page.locator('#diagH2')).toHaveText('2.025');
  });

  test(`${entry}: Auto reports the least-squares fit of the selected structure and withholds the model averages`, async t => {
    const page = await open(t, entry);
    const { fits, candidates, stats, q, df } = await page.evaluate(() => ({
      fits: window._nmaState.fits, candidates: window._nmaState.fitCandidates, stats: window._nmaState.lastStats,
      q: window._nmaState.globalQ, df: window._nmaState.residualDf
    }));
    near(q, 0.4015653266182467, 'joint lm.wfit Q (numpy)');
    assert.equal(df, 6);
    const expected = { DrugA: 0.48785830856062323, DrugB: 0.4169213582241463, DrugC: 0.44210912776826283 };
    for (const [treatment, target] of Object.entries(expected)) {
      assert.equal(fits[treatment].model, 'fp', `${treatment} model`);
      near(stats.find(s => s.treatment === treatment).target, target, `${treatment} target at dose 10 (numpy lm.wfit)`);
      // #918: Target MA / AUC MA / weights need a jointly fitted and scored ensemble; Auto withholds them.
      assert.ok(!Number.isFinite(stats.find(s => s.treatment === treatment).targetAvg), `${treatment} Target MA withheld`);
    }
    assert.deepEqual(candidates, {});
    const row = page.locator('#summaryBody tr').filter({ has: page.locator('td:first-child', { hasText: /^DrugA$/ }) });
    await expect(row.locator('td').nth(20)).toHaveText('0.488');
    await expect(page.locator('#qualityWarnings')).toContainText('Target MA, AUC MA and model weights are withheld');
  });

  test(`${entry}: Auto withholds an unidentifiable curve and warns`, async t => {
    const page = await open(t, entry);
    await parse(page, 'study,treatment,dose,effect,se\nS1,D,5,0.3,0.1\nS2,D,10,0.6,0.1\nS3,D,20,1.2,0.1');
    // R: lm.wfit(cbind(diag(3), log(c(5,10,20)+2.5)), c(.3,.6,1.2), rep(100,3))
    // has rank 3 and NA for the fourth coefficient: study indicators absorb all rows.
    await expect(page.locator('#qualityWarnings')).toContainText(/No curve for D: the data do not identify it/);
    const s = await page.evaluate(() => ({ fits: window._nmaState.fits, candidates: window._nmaState.fitCandidates, stats: window._nmaState.lastStats }));
    assert.equal(s.fits.D, undefined);
    assert.ok(!s.candidates.D?.length);
    assert.equal(s.stats.length, 0);
    await expect(page.locator('#summaryBody tr')).toHaveCount(0);
    await expect(page.locator('#diagQ')).toHaveText('-');
    await expect(page.locator('#resultBestTreatment')).not.toHaveText('D');
    // A subsequent valid input must clear the refusal.
    await page.locator('#loadSample').click();
    await expect(page.locator('#summaryBody tr')).toHaveCount(4);
    await expect(page.locator('#qualityWarnings')).not.toContainText('No curve for');
  });
}
