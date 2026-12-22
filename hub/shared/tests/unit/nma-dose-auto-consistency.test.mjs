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
      return { q: s.lastStats.reduce((v, r) => v + r.q, 0), df: s.lastStats.reduce((v, r) => v + r.df, 0),
        i2: s.globalI2, h2: s.globalH2, tau2: s.globalTau2, tau: s.tau2ByTreatment };
    });
    near(s.q, 7.752540122823, 'R joint lm.wfit Q');
    assert.equal(s.df, 9); // Existing displayed per-curve df convention.
    near(s.i2, 0, 'I2 from final Q');
    near(s.h2, s.q / s.df, 'H2 from final Q');
    // REML on the final adjusted responses, checked independently with the score
    // y' P^2 y - tr(P) = 0, P = W - WX(X'WX)^-1 X'W (R 4.6.0).
    near(s.tau.Placebo, 0.000139716511986665, 'R final-response Placebo REML');
    near(s.tau.DrugA, 0.000241329660061674, 'R final-response DrugA REML');
    near(s.tau2, 0.0000986811560101293, 'R final-response global tau2');
    await expect(page.locator('#diagI2')).toHaveText('0.0%');
    await expect(page.locator('#diagH2')).toHaveText('0.861');
  });

  test(`${entry}: Auto refits and scores candidates on the final response`, async t => {
    const page = await open(t, entry);
    const { data, candidates, stats } = await page.evaluate(() => ({
      data: window._nmaState.data, candidates: window._nmaState.fitCandidates, stats: window._nmaState.lastStats
    }));
    for (const treatment of ['DrugA', 'DrugB', 'DrugC']) {
      const pts = data.filter(r => r.treatment === treatment);
      const fit = candidates[treatment].find(f => f.model === 'log_linear');
      const x = pts.map(r => Math.log(r.dose + fit.shift));
      const slope = pts.reduce((s, r, i) => s + r.weight * x[i] * r.value, 0) / pts.reduce((s, r, i) => s + r.weight * x[i] ** 2, 0);
      const sse = pts.reduce((s, r, i) => s + r.weight * (r.value - slope * x[i]) ** 2, 0);
      near(fit.slope, slope, `${treatment} WLS slope`);
      near(fit.sse, sse, `${treatment} SSE`);
      near(fit.aicc, pts.length * Math.log(sse / pts.length) + 2 + 4 / (pts.length - 2), `${treatment} AICc`);
    }
    // R lm.wfit on DrugA's final response: log-linear SSE 2.219182633238868;
    // FP(1) SSE 0.088266444070685, AICc weights exp(-delta/2), target dose 10.
    near(candidates.DrugA.find(f => f.model === 'log_linear').sse, 2.219182633238868, 'R SSE');
    near(stats.find(s => s.treatment === 'DrugA').targetAvg, 0.4197588225664821, 'R Target MA');
    const row = page.locator('#summaryBody tr').filter({ has: page.locator('td:first-child', { hasText: /^DrugA$/ }) });
    await expect(row.locator('td').nth(21)).toHaveText('0.420');
  });

  test(`${entry}: Auto withholds an unidentifiable curve and warns`, async t => {
    const page = await open(t, entry);
    await parse(page, 'study,treatment,dose,effect,se\nS1,D,5,0.3,0.1\nS2,D,10,0.6,0.1\nS3,D,20,1.2,0.1');
    // R: lm.wfit(cbind(diag(3), log(c(5,10,20)+2.5)), c(.3,.6,1.2), rep(100,3))
    // has rank 3 and NA for the fourth coefficient: study indicators absorb all rows.
    await expect(page.locator('#qualityWarnings')).toContainText(/unidentifiable/i);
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
    await expect(page.locator('#qualityWarnings')).toHaveText('No warnings detected.');
  });
}
