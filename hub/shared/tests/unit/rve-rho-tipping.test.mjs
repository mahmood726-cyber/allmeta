// Tipping points in the working correlation rho (rve-meta). Fail-first: rhoTipping and toRhoTippingRScript did not exist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
require('../../../../shared/stats-qt.js');
const RVE = require('../../../../shared/rve.js'); globalThis.AlmRVE = RVE;
const X = require('../../../../shared/rve-extras.js');
const input = JSON.parse(readFileSync(new URL('../fixtures/p15-rpar-input.json', import.meta.url), 'utf8'));
const reference = JSON.parse(readFileSync(new URL('../fixtures/p15-rpar-reference.json', import.meta.url), 'utf8'));
const rowsFor = id => input.datasets.find(d => d.id === id).rows.map(([cluster, yi, vi, ...x]) => ({ cluster, yi, vi, X: [1, ...x] }));
const refAt = rho => reference.fits.find(f => f.dataset === 'ds2-rho-grid' && f.method === 'CR2' && f.centred === false && f.rho === rho);

test('ds2: the intercept tips p<0.05 once, between the frozen robumeta references at rho 0.6 (p>0.05) and 0.8 (p<0.05)', () => {
  const t = X.rhoTipping(rowsFor('ds2-rho-grid'));
  const tp = t.tipping.filter(z => z.kind === 'p');
  assert.equal(tp.length, 1); assert.equal(tp[0].coef_index, 0);
  const pLo = refAt(0.6).R.table[0].p, pHi = refAt(0.8).R.table[0].p;
  assert.ok(pLo > 0.05 && pHi < 0.05, `reference p at 0.6 = ${pLo}, at 0.8 = ${pHi}`);
  assert.ok(tp[0].rho > 0.6 && tp[0].rho < 0.8, String(tp[0].rho));
  assert.equal(tp[0].significant_below, false); // not significant at low rho, significant above the tipping point
  assert.ok(Math.abs(tp[0].p_at_tipping - 0.05) < 1e-9, `p at tipping = ${tp[0].p_at_tipping}`);
  assert.equal(t.tipping.filter(z => z.coef_index !== 0).length, 0);
  assert.deepEqual(t.refused, []);
});
test('the fine grid agrees with the six-point robumeta grid refits (engine consistency) and with the frozen R numbers to 1e-6', () => {
  const t = X.rhoTipping(rowsFor('ds2-rho-grid'));
  for (const rho of [0, 0.2, 0.4, 0.6, 0.8, 1]) {
    const pt = t.series[0][Math.round(rho * 100)], R = refAt(rho).R.table[0];
    assert.equal(pt.rho, rho);
    assert.ok(Math.abs(pt.estimate - R.estimate) < 1e-6 && Math.abs(pt.p - R.p) < 1e-6 && Math.abs(pt.ci_lo - R.ci_lo) < 1e-6, `rho ${rho}`);
  }
});
test('no tipping when rho does not matter (ds1: tau2 = 0)', () => {
  const t = X.rhoTipping(rowsFor('ds1-zero-tau'), { steps: 20 });
  assert.deepEqual(t.tipping, []);
});
test('a sign change is found as its own tipping point, with the estimate near zero there', () => {
  const rows = [["c0",-0.223,0.0191],["c0",-0.082,0.0209],["c1",0.046,0.0446],["c2",-0.125,0.0303],["c2",-0.264,0.0374],["c2",-0.076,0.0593],["c3",-0.007,0.04],["c3",0.075,0.0534],["c3",0.201,0.0112],["c3",0.117,0.0409],["c4",0.273,0.0262],["c4",0.334,0.0151],["c4",0.34,0.0115],["c4",0.115,0.0522],["c5",-0.231,0.043],["c6",0.113,0.0104],["c7",-0.204,0.0519],["c7",-0.097,0.0344],["c7",-0.18,0.0109],["c7",-0.267,0.0588]].map(([cluster, yi, vi]) => ({ cluster, yi, vi, X: [1] }));
  const s = X.rhoTipping(rows, { steps: 20 }).tipping.filter(z => z.kind === 'sign');
  assert.equal(s.length, 1); assert.ok(s[0].rho > 0.7 && s[0].rho < 0.75); assert.ok(Math.abs(s[0].estimate_at_tipping) < 1e-9);
});
test('data the engine refuses at every rho gives an empty result, listing the refused values, not an exception', () => {
  const t = X.rhoTipping(rowsFor('one-cluster'), { steps: 10 });
  assert.equal(t.refused.length, 11); assert.deepEqual(t.tipping, []); assert.deepEqual(t.series, []);
});
test('the R script finds the same tipping points with uniroot, uses the page data, and says it was not run', () => {
  const rows = rowsFor('ds2-rho-grid'), s = X.toRhoTippingRScript({ rows, names: ['a', 'b'], rho: 0.8 });
  assert.match(s, /uniroot\(g, c\(grid\[idx\[a\]\], grid\[idx\[a \+ 1\]\]\), tol = 1e-12\)/);
  assert.match(s, /NOT RUN by Ahmadmeta/); assert.match(s, /robu\(yi ~ a \+ b, data = d/); assert.match(s, /alpha <- 0\.05/);
  assert.ok(s.includes('library(clubSandwich)'));
  assert.ok(!/fit <- robu\(/.test(s));
});
