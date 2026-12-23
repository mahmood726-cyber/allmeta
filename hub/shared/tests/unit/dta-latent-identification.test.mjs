import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const L = require('../../../../dta-glmm/latent.js');
// Artificial regression counts from review #1184, not clinical evidence.
const data = Object.fromEntries(['y11', 'y10', 'y01', 'y00'].map((k, i) =>
  [k, Array(4).fill([5, 20, 20, 55][i])]));

test('unidentified four-study fit withholds the entire SE vector', () => {
  for (const mode of ['stable', 'r']) {
    const fit = L.fit(data, 'norm', 5, { mode });
    assert.ok(Number.isFinite(fit.logLik));
    // Two distinct, interior test-2 sensitivities yield the same cell probabilities
    // (0.05, 0.20, 0.20, 0.55) when the random-effect SD tends to zero.
    for (const probabilities of [[0.5, 0.15, 0.375, 0.65, 0.875], [0.25, 0.1, 0.5, 0.7, 5 / 6]]) {
      const par = probabilities.map(p => Math.log(p / (1 - p))).concat(-20);
      assert.ok(Math.abs(-L.negLogLik('norm', 5, par, data, mode) - fit.logLik) < 1e-6);
    }
    assert.equal(fit.se, null, `mode=${mode}: invalid covariance must not yield partial SEs`);
    assert.equal(fit.covarianceValid, false);
  }
});

test('near-zero random-effect SD is a boundary even with interior probabilities', () => {
  const fit = L.fit(data, 'norm', 5);
  assert.ok(fit.estimates[5] < 1e-3);
  assert.equal(fit.boundary, true);
});

test('panel warns and shows no SEs for the unidentified four-study fit', async () => {
  const { chromium } = require('@playwright/test');
  const root = new URL('../../../../', import.meta.url);
  const origin = 'http://127.0.0.1:8000';
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      const file = new URL('.' + url.pathname, root);
      if (url.origin !== origin || !file.href.startsWith(root.href)) return route.abort();
      try { await route.fulfill({ path: fileURLToPath(file) }); }
      catch { await route.fulfill({ status: 404, body: 'Not found' }); }
    });
    const page = await context.newPage();
    await page.goto(origin + '/dta-glmm/index.html');
    await page.locator('#lc-data').fill('A,5,20,20,55\nB,5,20,20,55\nC,5,20,20,55\nD,5,20,20,55');
    await page.locator('#lc-sel').selectOption('5');
    await page.locator('#lc-run').click();
    assert.deepEqual(await page.locator('#lc-table tbody tr td:last-child').allTextContents(), Array(6).fill('n/a'));
    assert.match(await page.locator('#lc-result').innerText(), /random-effect.*near zero/i);
    assert.match(await page.locator('#lc-result').innerText(), /covariance.*standard errors.*withheld/i);
  } finally { await browser.close(); }
});

test('documentation explicitly limits the no-lower-than-R claim to saved compatibility fits', () => {
  const readme = readFileSync(new URL('../../../../dta-glmm/README.md', import.meta.url), 'utf8');
  assert.match(readme, /saved R fits[^.]*no lower[^.]*compatibility mode/i);
  assert.match(readme, /log-likelihoods from the two modes are not directly comparable/i);
});
