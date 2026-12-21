// shared/cross-network-synthesis.js, opts.biasPrior (bias taken from outside the data) against R. Fixture:
// cross-network-bias-prior-r-validation.json, written by cross-network-bias-prior-r-validation.R: 80 contrasts (1-6
// RCTs, 0-3 IPD rows, 0-5 observational rows; effects of order 1e-3 to 1e4; bias SD 0, 0.05, 0.3 and 2 times the scale).
// Reference: GLS with the full covariance matrix by metafor::rma.mv; the page uses the closed form.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const X = require('../../../../shared/cross-network-synthesis.js');
const FX = JSON.parse(readFileSync(new URL('./cross-network-bias-prior-r-validation.json', import.meta.url), 'utf8'));
let worst = 0;

const rowsOf = c => c.yi.map((y, i) => ({ contrast: 'T', yi: y, vi: c.vi[i], design: c.design[i] }));
const priorOf = c => { const p = {}; for (const k of ['obs', 'ipd']) if (c.prior[k]) p[k] = { mean: c.prior[k][0], sd: c.prior[k][1] }; return p; };

test('bias prior: the synthesis and its SE equal GLS with the full covariance matrix (metafor rma.mv) on 80 contrasts', () => {
  assert.equal(FX.cases.length, 80);
  for (const c of FX.cases) {
    const r = X.fit(rowsOf(c), { biasPrior: priorOf(c) }).contrasts.T;
    const dm = Math.abs(r.mu_synthesis - c.mu) / Math.max(Math.abs(c.mu), c.scale * 1e-3), ds = Math.abs(r.se_synthesis - c.se) / c.se;
    worst = Math.max(worst, dm, ds);
    assert.ok(dm < 1e-9 && ds < 1e-9, `${c.id}: ${r.mu_synthesis} (${r.se_synthesis}) vs rma.mv ${c.mu} (${c.se})`);
    assert.ok(Math.abs(r.mu_anchor - c.mu_anchor) / Math.max(Math.abs(c.mu_anchor), c.scale * 1e-3) < 1e-10, `${c.id} anchor`);
  }
});

test('bias prior: a stream with a prior moves the estimate away from the RCT anchor; without a prior it does not', () => {
  const rows = [['A', -0.30, 0.02, 'rct'], ['A', -0.28, 0.025, 'rct'], ['A', -0.32, 0.018, 'rct'], ['A', -0.55, 0.014, 'obs'], ['A', -0.50, 0.012, 'obs']]
    .map(r => ({ contrast: r[0], yi: r[1], vi: r[2], design: r[3] }));
  const none = X.fit(rows).contrasts.A, known = X.fit(rows, { biasPrior: { obs: { mean: -0.1, sd: 0.05 } } }).contrasts.A;
  assert.ok(Math.abs(none.mu_synthesis - none.mu_anchor) < 1e-12, 'estimated offset: on the anchor');
  assert.ok(Math.abs(known.mu_synthesis - known.mu_anchor) > 0.02, 'external bias: moves');
  // the prior's SD limits what the stream can add: a very wide prior returns the anchor, bias known exactly adds most
  const wide = X.fit(rows, { biasPrior: { obs: { mean: -0.1, sd: 1e6 } } }).contrasts.A;
  assert.ok(Math.abs(wide.mu_synthesis - wide.mu_anchor) < 1e-6 && Math.abs(wide.se_synthesis - wide.se_anchor) < 1e-6);
  const exact = X.fit(rows, { biasPrior: { obs: { mean: -0.1, sd: 0 } } }).contrasts.A;
  assert.ok(exact.se_synthesis < known.se_synthesis && known.se_synthesis < wide.se_synthesis);
});

test('bias prior: a stream without a prior is left out with a warning; a single observational row is used when its bias is given', () => {
  const rows = [['A', -0.30, 0.02, 'rct'], ['A', -0.28, 0.025, 'rct'], ['A', -0.31, 0.008, 'ipd'], ['A', -0.32, 0.01, 'ipd'], ['A', -0.55, 0.014, 'obs']]
    .map(r => ({ contrast: r[0], yi: r[1], vi: r[2], design: r[3] }));
  const f = X.fit(rows, { biasPrior: { obs: { mean: -0.1, sd: 0.1 } } });
  assert.match(f.warnings.join(' '), /ipd rows are not used/);
  const base = X.fit(rows.filter(r => r.design !== 'ipd'));
  assert.ok(Math.abs(f.contrasts.A.mu_synthesis - base.contrasts.A.mu_anchor) > 1e-3, 'the single obs row moved the estimate');
  assert.deepEqual(f.contrasts.A.bias_prior_streams, ['obs']);
});

test('bias prior: no RCT, no prior effect (no anchor to correct against); invalid prior fields are ignored by the engine', () => {
  const rows = [['A', -0.5, 0.02, 'obs'], ['A', -0.4, 0.03, 'obs']].map(r => ({ contrast: r[0], yi: r[1], vi: r[2], design: r[3] }));
  const a = X.fit(rows).contrasts.A, b = X.fit(rows, { biasPrior: { obs: { mean: -0.1, sd: 0.1 } } }).contrasts.A;
  assert.equal(a.mu_synthesis, b.mu_synthesis);
  const rr = [['A', -0.3, 0.02, 'rct'], ['A', -0.5, 0.02, 'obs']].map(r => ({ contrast: r[0], yi: r[1], vi: r[2], design: r[3] }));
  assert.equal(X.fit(rr, { biasPrior: { obs: { mean: NaN, sd: 0.1 } } }).contrasts.A.bias_prior_streams, null);
});

test('bias prior: largest relative difference vs R (printed for the record)', () => { console.log('cross-network bias prior max relative difference vs rma.mv:', worst); });
