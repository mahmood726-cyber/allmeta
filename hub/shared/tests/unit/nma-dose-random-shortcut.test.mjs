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

// Synthetic regression fixture supplied in PR #1170's adversarial review; no clinical claims.
const CSV = `study,treatment,dose,effect,se
S0,Placebo,0,-0.229,0.208
S0,A,5,0.707,0.116
S0,B,5,0.605,0.246
S1,Placebo,0,-0.334,0.144
S1,A,10,0.489,0.195
S1,B,10,0.485,0.165
S2,Placebo,0,-0.037,0.156
S2,A,20,0.569,0.179
S2,B,20,0.87,0.132
S3,Placebo,0,-0.267,0.164
S3,A,30,1.046,0.123
S3,B,30,0.901,0.142`;

for (const entry of ['index.html', 'index.prod.html', 'nma-studio-standalone.html']) {
  for (const check of ['weights', 'joint coefficients']) {
    test(`${entry}: joint DL heterogeneity keeps ${check} consistent`, async t => {
      const page = await open(t, entry);
      await page.locator('.main-nav-tab[data-main-tab="model"]').click();
      await page.locator('#modelSelect').selectOption('log_linear');
      await page.locator('#randomEffectsToggle').check();
      await page.locator('#tau2Method').selectOption('dl');
      await page.locator('#multiArmToggle').uncheck();
      await page.locator('#baselineToggle').uncheck();
      await page.locator('#targetDoseNumber').fill('10');
      await page.locator('#targetDoseNumber').press('Tab');
      await page.locator('.main-nav-tab[data-main-tab="data"]').click();
      await parse(page, CSV);
      const s = await page.evaluate(() => ({
        data: window._nmaState.data, fits: window._nmaState.fits,
        tau: window._nmaState.tau2ByTreatment, stats: window._nmaState.lastStats
      }));
      // #918's joint model: ONE tau2 for every arm, estimated with the study offsets and both curves profiled out. On this
      // fixture the joint fixed-effect Q is 7.17555643 on 6 residual df and the DL estimate 0.00528213638981875 (metafor
      // 4.8-0, joint design: study indicators + log((dose + 2.5) / 2.5) per drug). The per-treatment DL value 0.00106 that this test
      // used to require treated the study offsets as known, and is not what R's rma on the joint design gives.
      for (const t of ['Placebo', 'A', 'B']) near(s.tau[t], 0.00528213638981875, `joint DL tau2 of ${t}`);
      if (check === 'weights') {
        for (const r of s.data) {
          near(r.weight, 1 / (1 / r.baseWeight + s.tau[r.treatment]), `${r.study}/${r.treatment} weight`);
          near(r.tau2, s.tau[r.treatment], `${r.study}/${r.treatment} tau2`);
        }
      } else {
        // Independent WLS normal equations: both study offsets and curve slopes must
        // be stationary at the reported random-effects weights (not just a curve refit).
        const residual = r => r.effect - r.studyOffset - s.fits[r.treatment].slope * Math.log1p(r.dose / s.fits[r.treatment].shift);
        const w = r => 1 / (1 / r.baseWeight + s.tau[r.treatment]);
        for (const study of new Set(s.data.map(r => r.study))) {
          near(s.data.filter(r => r.study === study).reduce((v, r) => v + w(r) * residual(r), 0), 0, `${study} offset score`);
        }
        for (const treatment of ['A', 'B']) {
          const rows = s.data.filter(r => r.treatment === treatment);
          const fit = s.fits[treatment];
          near(rows.reduce((v, r) => v + w(r) * Math.log1p(r.dose / fit.shift) * residual(r), 0), 0, `${treatment} slope score`);
          near(fit.sse, rows.reduce((v, r) => v + w(r) * residual(r) ** 2, 0), `${treatment} weighted SSE`);
        }
        // metafor rma(method = "DL") on study indicators and treatment log-dose columns, weights 1 / (se^2 + tau2).
        near(s.stats.find(r => r.treatment === 'A').target, 0.760689476944425, 'R weighted target');
        const row = page.locator('#summaryBody tr').filter({ has: page.locator('td:first-child', { hasText: /^A$/ }) });
        assert.ok((await row.innerText()).includes('0.761'), 'display must round the corrected target to 0.761');
      }
    });
  }
}
