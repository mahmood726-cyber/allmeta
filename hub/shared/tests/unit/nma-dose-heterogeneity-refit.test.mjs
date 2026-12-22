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
  await expect(page.locator('#status')).toHaveText('Sample loaded.', { timeout: 60_000 });
  return page;
}
const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-6, `${label}: ${actual} != ${expected}`);
async function parse(page, csv) {
  await page.locator('#csvInput').fill(csv);
  await page.locator('#parseCsv').click();
}


// Synthetic adversarial-review fixture: regression data only, no clinical claims.
const CSV = `study,treatment,dose,effect,se
S0,Placebo,0,0.015,0.279033
S0,A,5,0.091,0.226022
S0,B,5,0.429,0.158100
S1,Placebo,0,-0.161,0.106768
S1,A,10,0.525,0.056231
S1,B,10,0.434,0.159354
S2,Placebo,0,-0.02,0.230192
S2,A,20,0.291,0.238458
S2,B,20,0.535,0.112605
S3,Placebo,0,-0.061,0.147694
S3,A,30,0.319,0.290049
S3,B,30,0.489,0.235996`;

for (const entry of ['index.html', 'index.prod.html', 'nma-studio-standalone.html']) {
  test(`${entry}: conditional weighted refit preserves one coherent heterogeneity diagnostic`, async t => {
    const page = await open(t, entry);
    await page.locator('.main-nav-tab[data-main-tab="model"]').click();
    await page.locator('#modelSelect').selectOption('log_linear');
    await page.locator('#randomEffectsToggle').check();
    await page.locator('#tau2Method').selectOption('dl');
    await page.locator('#multiArmToggle').uncheck();
    await page.locator('#baselineToggle').uncheck();
    await page.locator('.main-nav-tab[data-main-tab="data"]').click();
    await parse(page, CSV);
    const s = await page.evaluate(() => ({
      tau: window._nmaState.tau2ByTreatment,
      h2: window._nmaState.globalH2,
      weightedQ: window._nmaState.lastStats.reduce((sum, row) => sum + row.q, 0)
    }));
    // Independent R 4.6.0 lm.wfit: study indicators plus A/B log(dose + 2.5),
    // weights 1/se^2 (initial) and 1/(se^2 + treatment tau2) (conditional refit).
    // Retain the app's documented sum-of-per-curve df convention (9).
    near(s.tau.A, 0.002379016950873813, 'positive conditional tau2');
    near(s.weightedQ, 5.48832339159333, 'R weighted residual sum');
    near(s.h2, 0.659338903097565, 'R initial fixed-effect H2');
    // Q, df, Q p-value, Q/df, I2 and H2 must describe the initial fit together.
    await expect(page.locator('#diagQ')).toHaveText('5.934');
    await expect(page.locator('#diagDf')).toHaveText('9.000');
    await expect(page.locator('#diagQp')).toHaveText('0.747');
    await expect(page.locator('#diagH2')).toHaveText('0.659');
    await expect(page.locator('#diagDispersion')).toHaveText('0.659');
    await expect(page.locator('#diagI2')).toHaveText('0.0%');

    // A later dataset must not reuse the saved diagnostic from this conditional refit.
    await page.locator('.main-nav-tab[data-main-tab="model"]').click();
    await page.locator('#randomEffectsToggle').uncheck();
    await page.locator('.main-nav-tab[data-main-tab="data"]').click();
    await parse(page, CSV.split('\n').map((line, i) => {
      if (!i) return line;
      const row = line.split(',');
      row[3] = Number(row[3]) / 2;
      return row.join(',');
    }).join('\n'));
    await expect(page.locator('#diagQ')).toHaveText('1.484');
    await expect(page.locator('#diagH2')).toHaveText('0.165');
    await expect(page.locator('#diagDispersion')).toHaveText('0.165');
  });
}
