// nma-dose-response-app: results must not depend on the unit the dose is typed in (mg against g or micrograms).
// The page's sample (13 rows, 4 drugs) is re-entered with every dose multiplied by c, the target dose moved with it,
// and with every effect and standard error multiplied by c (outcome unit). Q is unit-free, tau^2 scales with the
// squared outcome unit, target effects scale with the outcome unit and do not move with the dose unit.
// Standard errors are divided by 5.5 so that heterogeneity is present (tau^2 > 0 where the model allows it).
// Fault class: unit dependence (wave-2 lane w2-dose of the R-package bug registers).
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
async function open(t) {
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
  await page.goto('http://127.0.0.1:8000/nma-dose-response-app/index.html');
  await expect(page.locator('#status')).toHaveText('Sample loaded.');
  return page;
}
async function run(page, sample, cd, cy, model, re) {
  const csv = sample.split('\n').map((l, i) => {
    if (!i || !l.trim()) return l;
    const r = l.split(',');
    r[2] = String(Number(r[2]) * cd); r[3] = String(Number(r[3]) * cy); r[4] = String(Number(r[4]) / 5.5 * cy);
    return r.join(',');
  }).join('\n');
  await page.locator('#csvInput').fill(csv);
  await page.locator('#parseCsv').click();
  await page.waitForTimeout(150);
  await page.evaluate(([m, re, td]) => {
    const fire = (e) => e.dispatchEvent(new Event('change', { bubbles: true }));
    const e = document.querySelector('#modelSelect'); e.value = m; fire(e);
    const f = document.querySelector('#tau2Method'); f.value = 'reml'; fire(f);
    const g = document.querySelector('#randomEffectsToggle'); if (g.checked !== re) { g.checked = re; fire(g); }
    const h = document.querySelector('#targetDoseNumber'); h.value = String(td); h.dispatchEvent(new Event('input', { bubbles: true })); fire(h);
  }, [model, re, 10 * cd]);
  await page.waitForTimeout(700);
  return page.evaluate(() => { const s = window._nmaState; return { q: s.globalQ, tau2: s.globalTau2, td: s.targetDose, t: s.lastStats.map(x => x.target) }; });
}
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-12);

for (const model of ['log_linear']) for (const re of [false, true]) {
  test(`${model}, random effects ${re}: Q, tau^2 and target effects do not depend on the dose or outcome unit`, { todo: "decision: the default log-linear curve is slope x log(dose + shift) with no intercept, so it depends on the dose unit" }, async (t) => {
    const page = await open(t);
    const sample = await page.locator('#csvInput').inputValue();
    const base = await run(page, sample, 1, 1, model, re);
    assert.ok(base.q > 0 && base.t.length === 4, `base fit: ${JSON.stringify(base)}`);
    // dose x1000 (g to mg) and outcome x1000; dose x0.001 is not used because the target-dose box has step 0.1
    for (const [cd, cy] of [[1000, 1], [1, 1000], [1, 0.001]]) {
      const r = await run(page, sample, cd, cy, model, re);
      assert.equal(r.td, 10 * cd, 'target dose moved with the unit');
      assert.ok(rel(r.q, base.q) < 1e-6, `dose x${cd}, outcome x${cy}: Q ${r.q}, was ${base.q}`);
      assert.ok(rel(r.tau2 / cy / cy, base.tau2) < 1e-6, `dose x${cd}, outcome x${cy}: tau^2 ${r.tau2 / cy / cy}, was ${base.tau2}`);
      r.t.forEach((v, i) => assert.ok(Math.abs(v / cy - base.t[i]) < 1e-6 * Math.max(1, Math.abs(base.t[i])), `dose x${cd}, outcome x${cy}: target ${i} ${v / cy}, was ${base.t[i]}`));
    }
  });
}
