/**
 * bayes-full-parity.spec.mjs: the Full Bayesian (integrate over tau) engine of the bayesian-ma
 * page, run inside the real page in a browser, against the independent base-R integrate()
 * reference (bayesian-ma/tests/fixtures/bayes-full-reference.json: 6 datasets x 9 tau priors x
 * 2 effect priors = 108 cases, R 4.5). The node test of the same fixture runs the file outside a
 * browser; this one runs the code the page loaded, in Chromium/Firefox/WebKit.
 * Tolerance |page - R| / max(1, |R|) <= 1e-6, as in the node test.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const APP_URL = ALM_BASE_URL + '/bayesian-ma/';
const F = JSON.parse(readFileSync(
  new globalThis.URL('../../../bayesian-ma/tests/fixtures/bayes-full-reference.json', import.meta.url), 'utf-8'));

test('page-loaded full Bayesian engine matches R on 108 cases', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(APP_URL);
  await page.waitForFunction(() => window.BayesFull && typeof window.BayesFull.fit === 'function');
  const out = await page.evaluate((cases) => {
    const val = (x) => (x === 'Infinity' ? Infinity : x === '-Infinity' ? -Infinity : x);
    const rows = [];
    for (const c of cases) {
      const studies = c.y.map((y, i) => ({ label: 'S' + (i + 1), est: y, se: c.se[i] }));
      const id = c.dataset + ' ' + c.tauPrior.type + ' ' + c.muPrior.type;
      let j;
      try { j = window.BayesFull.fit(studies, { tauPrior: c.tauPrior, muPrior: c.muPrior }); }
      catch (e) { rows.push({ id, improper: /improper/i.test(String(e.message)), expectImproper: !!c.result.error }); continue; }
      if (c.result.error) { rows.push({ id, improper: false, expectImproper: true }); continue; }
      const r = c.result;
      const chk = (w, a, b, o, key) => {
        b = val(b); if (b == null) return;
        if (!Number.isFinite(b)) { rows.push({ id, w, d: a === null && o && o.notes && /does not exist/.test(o.notes[key]) ? 0 : Infinity }); return; }
        rows.push({ id, w, d: Math.abs(a - b) / Math.max(1, Math.abs(b)) });
      };
      for (const g of ['tau', 'mu', 'pred']) for (const k of Object.keys(r[g])) chk(g + '.' + k, j[g][k], r[g][k], j[g], k);
      r.shrink.forEach((s, i) => { for (const k of Object.keys(s)) chk('shrink' + (i + 1) + '.' + k, j.shrink[i][k], s[k]); });
      for (const k of ['bf_tau0', 'bf_mu0', 'logml']) chk(k, j[k], r[k]);
    }
    return rows;
  }, F.cases);
  let n = 0, worst = 0;
  for (const r of out) {
    if (r.expectImproper !== undefined) { expect(r.improper, r.id + ' should be refused as improper').toBe(r.expectImproper); continue; }
    n++; worst = Math.max(worst, r.d);
    expect(r.d, `${r.id} ${r.w}`).toBeLessThanOrEqual(1e-6);
  }
  expect(n).toBeGreaterThan(2000);
  console.log('compared', n, 'numbers in the page; max relative difference', worst.toExponential(2));
});
