// nma-dose-response-app: adding the same constant to every arm's outcome (a different origin of the outcome scale)
// must not change the dose-response curves. The whole-network model has a free offset per study, so the constant
// belongs to the offsets.
// Class: results that depend on where the outcome scale has its zero or on its unit (class reported in the 23 Dec 2026
// audit of pcnetmeta, row P01: outcome x 1000 + 5000, and of gemtc, row G02).
// On main before this change, with the fractional-polynomial model (and "auto", which picked it) the page's own sample
// data + 5 gave FP(0.5) curves instead of FP(1): DrugA at dose 10 was 0.553 instead of 0.488, DrugA at the top dose
// 0.958 instead of 1.464. The FP powers were chosen in a first sweep on the raw effects, before any study offset.
// Emax, Hill and log-linear were already unaffected (to optimiser tolerance) and are pinned here too.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium, expect } = require('@playwright/test');
const root = fileURLToPath(new URL('../../../../', import.meta.url));
let browser;
before(async () => { browser = await chromium.launch({ headless: true }); });
after(async () => { await browser?.close(); });
async function open(t, entry = 'index.html') {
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

// The page's own sample network, and the same with a little noise so that the FP power differs between treatments.
const SAMPLE = [['S1', 'Placebo', 0, 0, 0.12], ['S1', 'DrugA', 5, 0.28, 0.15], ['S1', 'DrugB', 10, 0.42, 0.14], ['S2', 'Placebo', 0, 0, 0.11],
  ['S2', 'DrugA', 10, 0.56, 0.13], ['S2', 'DrugC', 15, 0.64, 0.15], ['S3', 'Placebo', 0, 0, 0.1], ['S3', 'DrugB', 20, 0.72, 0.13],
  ['S3', 'DrugC', 25, 0.83, 0.14], ['S4', 'Placebo', 0, 0, 0.12], ['S4', 'DrugA', 20, 0.82, 0.16], ['S4', 'DrugB', 30, 0.92, 0.15], ['S4', 'DrugC', 35, 1.02, 0.16]];
const NOISE = [0.03, -0.02, 0.05, -0.04, 0.01, 0.02, -0.03, 0.04, -0.01, 0.02, -0.05, 0.03, 0.01];
const NOISY = SAMPLE.map((r, i) => [r[0], r[1], r[2], +(r[3] + NOISE[i]).toFixed(3), r[4]]);
const csv = (rows, add) => 'study,treatment,dose,effect,se\n' + rows.map(r => [r[0], r[1], r[2], r[3] + add, r[4]].join(',')).join('\n');

async function fit(t, model, rows, add, entry) {
  const page = await open(t, entry);
  await page.locator('.main-nav-tab[data-main-tab="model"]').click();
  await page.locator('#modelSelect').selectOption(model);
  await page.locator('.main-nav-tab[data-main-tab="data"]').click();
  await page.locator('#csvInput').fill(csv(rows, add));
  await page.locator('#parseCsv').click();
  await expect(page.locator('#status')).toHaveText('Parsed 13 rows.');
  return page.evaluate(() => {
    const s = window._nmaState;
    return s.lastStats.map(x => ({ treatment: x.treatment, model: x.model + (x.modelDetail ? ' ' + x.modelDetail : ''), target: x.target, auc: x.auc,
      curve: (s.lastCurves.find(c => c.treatment === x.treatment) || { points: [] }).points.map(p => p.value) }));
  });
}
function assertSame(a, b, tol, label) {
  assert.deepEqual(b.map(x => [x.treatment, x.model]), a.map(x => [x.treatment, x.model]), `${label}: same treatments and curve types`);
  a.forEach((x, i) => {
    const y = b[i];
    assert.ok(Math.abs(x.target - y.target) <= tol, `${label} ${x.treatment} effect at the target dose: ${x.target} vs ${y.target}`);
    assert.ok(Math.abs(x.auc - y.auc) <= tol * 100, `${label} ${x.treatment} AUC: ${x.auc} vs ${y.auc}`);
    assert.equal(x.curve.length, y.curve.length);
    x.curve.forEach((v, j) => assert.ok(Math.abs(v - y.curve[j]) <= tol, `${label} ${x.treatment} curve point ${j}: ${v} vs ${y.curve[j]}`));
  });
}

for (const model of ['fp', 'auto']) for (const [name, rows] of [['sample', SAMPLE], ['noisy sample', NOISY]]) {
  test(`${model}, ${name}: curves do not move when every outcome is shifted by a constant`, async t => {
    const base = await fit(t, model, rows, 0);
    assert.ok(base.length === 4 && base.slice(1).every(x => /^fp FP/.test(x.model)), 'three fractional-polynomial curves and the reference');
    for (const add of [5, -3, 5000]) assertSame(base, await fit(t, model, rows, add), 1e-9, `+${add}`);
  });
}

test('fp, sample: the unshifted result is the one main gave (FP(1); DrugA 0.487858 at dose 10)', async t => {
  const base = await fit(t, 'fp', SAMPLE, 0);
  assert.deepEqual(base.map(x => x.model), ['fp FP(0)', 'fp FP(1)', 'fp FP(1)', 'fp FP(1)']);
  assert.ok(Math.abs(base[1].target - 0.48785830856062307) < 1e-9);
  assert.ok(Math.abs(base[2].target - 0.4169213582241461) < 1e-9);
  assert.ok(Math.abs(base[3].target - 0.44210912776826267) < 1e-9);
});

for (const model of ['emax', 'hill', 'log_linear']) {
  test(`${model}: already unaffected by the outcome origin (pinned, optimiser tolerance)`, async t => {
    const base = await fit(t, model, NOISY, 0);
    assert.equal(base.length, 4);
    for (const add of [5, 5000]) assertSame(base, await fit(t, model, NOISY, add), model === 'log_linear' ? 1e-9 : 2e-5, `+${add}`);
  });
}

for (const entry of ['index.prod.html', 'nma-studio-standalone.html']) {
  test(`${entry}: the built pages carry the same engine (fp, sample + 5)`, async t => {
    assertSame(await fit(t, 'fp', SAMPLE, 0, entry), await fit(t, 'fp', SAMPLE, 5, entry), 1e-9, '+5');
  });
}
