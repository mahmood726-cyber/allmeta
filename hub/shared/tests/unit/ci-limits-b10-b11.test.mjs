// Supplement to the archived R checks of cross-design, cross-network, everything-model and living-rob-pool.
// Found by the planted-defect run (validation/series-b10-b12): a sign flip in the confidence limits survived
// the archived checks at several sites, because those checks compare mu and SE (and, for cross-design naive,
// the limits) but not the limits of every estimator. This test fixes that: every reported limit must equal
// estimate -/+ qnorm(0.975) * SE for the same corpus cases.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const rd = n => JSON.parse(readFileSync(new URL(n, import.meta.url), 'utf8'));
const Z = 1.959963984540054;
let checked = 0;
function limits(tag, est, se, lo, hi) {
  if (!Number.isFinite(est) || !Number.isFinite(se)) return; // no estimate (for example no RCT anchor): nothing to bound
  assert.ok(Number.isFinite(lo) && Number.isFinite(hi), `${tag}: estimate ${est} and SE ${se} are finite but the limits are ${lo}, ${hi}`);
  const s = Math.abs(est) + se + 1e-300;
  assert.ok(Math.abs(lo - (est - Z * se)) <= 1e-12 * s, `${tag}: lower ${lo} vs ${est - Z * se}`);
  assert.ok(Math.abs(hi - (est + Z * se)) <= 1e-12 * s, `${tag}: upper ${hi} vs ${est + Z * se}`);
  assert.ok(lo <= hi, `${tag}: lower above upper`); checked++;
}

test('cross-design: every estimator reports limits = estimate -/+ z * SE', () => {
  const E = require('../../../../shared/cross-design.js'); const J = rd('./cross-design-r-validation.json');
  for (const c of J.cases) {
    const f = E.fitAll(c.y.map((y, i) => ({ yi: y, vi: c.v[i], design: c.obs[i] ? 'obs' : 'rct' })), { alpha: c.alpha });
    for (const k of ['naive', 'powerPrior', 'designBias']) { const r = f[k]; if (r && Number.isFinite(r.mu)) limits(`cross-design ${c.id} ${k}`, r.mu, r.sePost ?? r.se, r.ci_lo, r.ci_hi); }
  }
});

test('cross-network: synthesis limits = estimate -/+ z * SE', () => {
  const X = require('../../../../shared/cross-network-synthesis.js'); const FX = rd('./cross-network-r-validation.json');
  for (const c of FX.cases) {
    const r = X.fit(c.yi.map((y, i) => ({ contrast: 'T', yi: y, vi: c.vi[i], design: c.design[i] }))).contrasts.T;
    const lo = r.ci_lo ?? r.ci?.[0], hi = r.ci_hi ?? r.ci?.[1];
    limits(`cross-network ${c.id}`, r.mu_synthesis, r.se_synthesis, lo, hi);
  }
});

test('everything-model: outcome limits = estimate -/+ z * SE', () => {
  const E = require('../../../../shared/everything-model.js'); const J = rd('./everything-model-r-validation.json');
  for (const c of J.cases) {
    const f = E.fit(c.y.map((y, i) => ({ study: c.study[i], time: c.time[i], outcome: c.outcome[i], yi: y, vi: c.v[i] })), {});
    const outs = Object.values(f.mu); assert.ok(outs.length > 0, `case ${c.id}: no outcomes`);
    for (const o of outs) limits(`everything-model ${c.id}`, o.estimate, o.se, o.ci_lo, o.ci_hi);
  }
});

test('living-rob-pool: snapshot limits = estimate -/+ z * SE', () => {
  const M = require('../../../../shared/living-rob-pool.js'); const REF = rd('./living-rob-pool-r-validation.json');
  const toRows = rows => rows.map(([yi, vi, pub, hist]) => ({ yi, vi, published_date: pub, rob_history: hist.split(';').map(h => { const [date, rob] = h.split('|'); return { date, rob }; }) }));
  for (const c of REF.cases) for (const s of M.poolOverTime(toRows(c.rows), c.snapshots.map(x => x.date))) limits(`living-rob-pool ${c.name} ${s.date}`, s.mu, s.se, s.ci_lo, s.ci_hi);
});

test('enough limits were checked', () => { assert.ok(checked > 1500, `${checked} limit pairs`); console.log(`# ${checked} limit pairs checked`); });
