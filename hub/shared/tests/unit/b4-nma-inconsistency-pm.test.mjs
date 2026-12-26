// [B4] nma-inconsistency: unit-free Paule-Mandel tau2. tau2_PM() in nma-inconsistency/index.html bracketed
// the root of Q(tau2) = df from hi = max(0.001, Q/df) and stopped bisecting at hi - lo < 1e-13 * max(1, mid).
// Q/df is unitless and both 0.001 and the 1e-13 floor are in effect units squared, so with effects and SEs
// multiplied by 1e-8 (true tau2 ~ 1e-18) the bisection stopped at a width of ~1e-13 and returned a
// number unrelated to the data (tau2 / s^2 = 271 instead of 0.0154 on PR #798's two-arm network), with no
// refusal. Runs the page's own engine in node:vm (nma-inconsistency/tests/numerics-harness.mjs).
//  (1) PM (and DL, FE as a check) at x1e-8, x1e-4, x1, x1e4, x1e8, two-arm network and a network with a
//      three-arm study: tau2 scales by the factor squared, estimates and SEs by the factor, and z, p and Q
//      of every node-split and of the global test are unchanged (1e-9 relative);
//  (2) PM at every factor matches the R reference at x1 under the exact unit transformation: tau2 is the
//      root of netmeta's own random-effects Q(tau2) = df, node-splits and global test are netmeta's at that
//      tau (tests/fixtures/b4-nma-inconsistency-pm-reference.R -> .json; netmeta 3.6.1 has no method.tau="PM");
//  (3) the root is a root: Q(tau2) = df to 1e-9 relative at every factor;
//  (4) a root that cannot be bracketed is refused by name, not answered with a bound.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { harness } from '../../../../nma-inconsistency/tests/numerics-harness.mjs';

const root = new URL('../../../../', import.meta.url);
const ref = JSON.parse(readFileSync(new URL('tests/fixtures/b4-nma-inconsistency-pm-reference.json', root), 'utf8'));
const SCALES = [1e-8, 1e-4, 1, 1e4, 1e8];
const NETWORKS = ['two', 'multi'];
const TOL = 1e-9;
const RTOL = { two: 1e-9, multi: 1e-6 };   // as PR #798 and the existing validation

const text = (net, s) => ref.networks[net].map(r => [r.A, r.B, r.te * s, r.se * s, r.study].join(',')).join('\n');
const refCase = net => ref.cases.find(c => c.network_name === net);
function load(net, model, scale) {
  const { c, elements } = harness();
  elements.get('f-model').value = model;
  c.__almIncoLoad(text(net, scale));
  return { c, r: c._almLastInco() };
}
const sameScaled = (a, b, s, what) => assert.ok(Number.isFinite(a) && Math.abs(a / s - b) <= TOL * Math.max(Math.abs(b), 0.01),
  `${what}: page ${a} / ${s} = ${a / s}, x1 ${b}`);
const sameRel = (a, b, what) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= TOL * Math.max(Math.abs(b), 1e-12),
  `${what}: ${a} versus x1 ${b}`);
const nearR = (a, b, tol, what) => assert.ok(Number.isFinite(a) && Math.abs(a - b) / Math.max(1, Math.abs(b)) <= tol,
  `${what}: page ${a}, R ${b}`);
const nearRel = (a, b, tol, what) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol * Math.abs(b),
  `${what}: page ${a}, R ${b} (relative ${Math.abs(a - b) / Math.abs(b)})`);
const nearP = (a, b, what) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= 1e-9, `${what}: page ${a}, R ${b}`);
const refused = r => r && r.status === 'refused';

// ---------------------------------------------------------------- (1) scale invariance
for (const net of NETWORKS) for (const model of ['PM', 'DL', 'FE']) {
  test(`(1) ${net} ${model}: tau2, node-splits and the global test scale exactly with the units, x1e-8 to x1e8`, () => {
    const r0 = load(net, model, 1).r;
    assert.ok(!refused(r0), `${net} ${model} x1 refused: ${r0 && r0.reason}`);
    assert.ok(r0.nodeSplit.length > 0, `${net} ${model} x1 has node-splits`);
    for (const s of SCALES) if (s !== 1) {
      const r = load(net, model, s).r, w = `${net} ${model} x${s}`;
      assert.ok(!refused(r), `${w} refused: ${r && r.reason}`);
      sameScaled(r.tau2, r0.tau2, s * s, `${w} tau2 / s^2`);
      sameRel(r.dbt.Q, r0.dbt.Q, `${w} global Q`); assert.equal(r.dbt.df, r0.dbt.df, `${w} global df`);
      sameRel(r.dbt.p, r0.dbt.p, `${w} global p`);
      for (const [t, v] of Object.entries(r0.estimatesRandom)) if (v.se > 0) {
        sameScaled(r.estimatesRandom[t].est, v.est, s, `${w} network estimate ${t}`);
        sameScaled(r.estimatesRandom[t].se, v.se, s, `${w} network SE ${t}`);
      }
      assert.equal(r.nodeSplit.length, r0.nodeSplit.length, `${w} number of node-splits`);
      for (const s0 of r0.nodeSplit) {
        const m = r.nodeSplit.filter(x => x.comparison === s0.comparison);
        assert.equal(m.length, 1, `${w} one row for ${s0.comparison}`);
        const x = m[0], ww = `${w} ${s0.comparison}`;
        sameScaled(x.direct.mean, s0.direct.mean, s, ww + ' direct'); sameScaled(x.indirect.mean, s0.indirect.mean, s, ww + ' indirect');
        sameScaled(x.diff, s0.diff, s, ww + ' difference'); sameScaled(x.seDiff, s0.seDiff, s, ww + ' difference SE');
        sameRel(x.z, s0.z, ww + ' z'); sameRel(x.p, s0.p, ww + ' p');
      }
    }
  });
}

// ---------------------------------------------------------------- (2) R reference
for (const net of NETWORKS) for (const s of SCALES) {
  test(`(2) ${net} PM x${s}: matches the R reference at x1 under the unit transformation`, () => {
    const R = refCase(net), tol = RTOL[net], w = `${net} PM x${s}`;
    assert.ok(R.tau2 > 0, 'reference PM tau2 is positive');
    const r = load(net, 'PM', s).r;
    assert.ok(!refused(r), `${w} refused: ${r && r.reason}`);
    nearRel(r.tau2 / (s * s), R.tau2, tol, `${w} tau2 / s^2`);
    nearR(r.dbt.Q, R.global.Q, tol, `${w} global Q`); assert.equal(r.dbt.df, R.global.df, `${w} global df`);
    nearP(r.dbt.p, R.global.p, `${w} global p`);
    for (const [t, v] of Object.entries(R.network)) {
      nearR(r.estimatesRandom[t].est / s, v.est, tol, `${w} network estimate ${t}`);
      nearR(r.estimatesRandom[t].se / s, v.se, tol, `${w} network SE ${t}`);
    }
    assert.ok(R.splits.length > 0, 'reference has node-splits');
    assert.equal(r.nodeSplit.length, R.splits.length, `${w} number of node-splits`);
    for (const x of R.splits) {
      const m = r.nodeSplit.filter(y => y.comparison === x.label);
      assert.equal(m.length, 1, `${w} one row for ${x.label}`);
      const p = m[0], ww = `${w} ${x.label}`;
      nearR(p.direct.mean / s, x.direct, tol, ww + ' direct'); nearR(p.indirect.mean / s, x.indirect, tol, ww + ' indirect');
      nearR(p.diff / s, x.diff, tol, ww + ' difference'); nearR(p.seDiff / s, x.diff_se, tol, ww + ' difference SE');
      nearR(p.z, x.z, tol, ww + ' z'); nearP(p.p, x.p, ww + ' p');
    }
  });
}

// ---------------------------------------------------------------- (3) the root is a root
test('(3) PM tau2 solves Q(tau2) = df at every factor', () => {
  for (const net of NETWORKS) for (const s of SCALES) {
    const { c } = harness();
    const rows = c.parse(text(net, s));
    const t2 = c.estimateTau2(rows, 'PM'), fit = c.fitNMA(rows, null, t2);
    assert.ok(t2 > 0, `${net} x${s}: tau2 ${t2}`);
    assert.ok(Math.abs(fit.Q - fit.df) <= 1e-9 * fit.df, `${net} x${s}: Q(tau2) = ${fit.Q}, df = ${fit.df}, tau2 = ${t2}`);
  }
});

// ---------------------------------------------------------------- (4) no silent bound
test('(4) a Paule-Mandel root that cannot be bracketed is refused by name, not returned as a bound', () => {
  const { c } = harness();
  const rows = c.parse(text('two', 1));
  // A fit whose Q never comes down to df, at any tau2: the estimator must throw, not return its last bracket.
  const realFit = c.fitNMA;
  c.fitNMA = (rr, rt, t2) => Object.assign({}, realFit(rr, rt, t2), { Q: 1e6 });
  let out, err;
  try { out = c.estimateTau2(rows, 'PM'); } catch (e) { err = e; } finally { c.fitNMA = realFit; }
  assert.ok(err && /Paule-Mandel/.test(err.message), `expected a named Paule-Mandel refusal; returned ${out}, threw ${err && err.message}`);
});
