// [B4] transported-nma: unit-free Paule-Mandel tau2. The page's random-effects NMA (source and transported) takes
// tau2 from AlmMultiplicativeNMA._tau2_PM (shared/multiplicative-nma.js), which bracketed the root of
// Q(tau2) = n - p from hi = max(0.01, Q/df) and stopped bisecting at hi - lo < 1e-12. Q/df is unitless while
// 0.01 and 1e-12 are in effect units squared, so with effects and SEs multiplied by 1e-8 (true tau2 ~ 1e-17)
// the bisection stopped at a width of ~1e-12 and returned a number unrelated to the data (tau2 / s^2 = 3008
// instead of 0.1239; transported CI lower bound / s = -88.8 instead of -0.305; P-scores changed), with no refusal.
// The same estimator is the additive-RE comparison of the multiplicative-nma page.
// Runs the shared engines in node:vm, as the page loads them (ma-core.js, multiplicative-nma.js, transported-nma-v1.js).
//  (1) at x1e-8, x1e-4, x1, x1e4: tau2 scales by s^2, effects and CI bounds by s, P-scores and ESS unchanged
//      (1e-9 relative), for the source and the transported NMA;
//  (2) at every factor the result matches the R reference at x1 under the exact unit transformation
//      (tests/fixtures/b4-transported-nma-pm-reference.R -> .json; metafor 5.2.1, PM root by uniroot);
//  (3) the root is a root: Q(tau2) = df to 1e-9 relative at every factor;
//  (4) the bracket starts at the data's own scale: SEs of 1e-40 with tau2 ~ 0.1 are fitted, not refused.
// x1e8 was refused by a separate root cause (an absolute 1e-14 pivot in inverse()), fixed and tested in
// b4-multiplicative-nma-pivot.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const ref = JSON.parse(readFileSync(new URL('tests/fixtures/b4-transported-nma-pm-reference.json', root), 'utf8'));
const SCALES = [1e-8, 1e-4, 1, 1e4];
const TOL = 1e-9;

function engines() {
  const ctx = { console };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of ['shared/ma-core.js', 'shared/multiplicative-nma.js', 'shared/transported-nma-v1.js'])
    vm.runInContext(readFileSync(new URL(f, root), 'utf8'), ctx, { filename: f });
  return ctx;
}
function run(s) {
  const c = engines();
  const rows = ref.rows.map((r, i) => ({ trtA: r.trtA, trtB: r.trtB, yi: r.yi * s, sei: r.sei * s, study: i, _label: r.study }));
  const studies = ref.rows.map(r => ({ label: r.study, cov: { age: r.age } }));
  return c.AlmTransportedNMA.run({ studies, rows, treatments: ref.treatments, target: ref.target, higherIsBetter: true });
}
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
function compare(bad, what, page, expected) {
  if (!(Number.isFinite(page) && rel(page, expected) <= TOL)) bad.push(`${what}: page ${page}, expected ${expected}`);
}

// ---------------------------------------------------------------- (1) scale invariance
test('(1) source and transported NMA scale exactly with the units of the effects, x1e-8 to x1e4', () => {
  const r0 = run(1), bad = [];
  assert.equal(r0.ok, true, r0.error);
  assert.ok(r0.source.tau2 > 0 && r0.transported.tau2 > 0, 'the x1 network is heterogeneous');
  for (const s of SCALES) if (s !== 1) {
    const r = run(s);
    if (!r.ok) { bad.push(`x${s} refused: ${r.error}`); continue; }
    for (const part of ['source', 'transported']) {
      const a = r[part], b = r0[part], w = `x${s} ${part}`;
      compare(bad, `${w} tau2 / s^2`, a.tau2 / (s * s), b.tau2);
      for (const t of ref.treatments.slice(1)) {
        compare(bad, `${w} ${t} estimate / s`, a.effects[t].estimate / s, b.effects[t].estimate);
        compare(bad, `${w} ${t} CI lower / s`, a.effects[t].ciLo / s, b.effects[t].ciLo);
        compare(bad, `${w} ${t} CI upper / s`, a.effects[t].ciHi / s, b.effects[t].ciHi);
      }
      for (const t of ref.treatments) compare(bad, `${w} P-score ${t}`, a.pScore[t], b.pScore[t]);
    }
    compare(bad, `x${s} ESS`, r.transport.ess, r0.transport.ess);
  }
  assert.equal(bad.length, 0, `${bad.length} quantities do not scale with the units:\n  ` + bad.join('\n  '));
});

// ---------------------------------------------------------------- (2) R reference
for (const s of SCALES) {
  test(`(2) x${s}: source and transported NMA match the R reference at x1 under the unit transformation`, () => {
    const r = run(s), bad = [];
    assert.equal(r.ok, true, `x${s} refused: ${r.error}`);
    compare(bad, 'ESS', r.transport.ess, ref.ess);
    for (const part of ['source', 'transported']) {
      const a = r[part], R = ref[part];
      compare(bad, `${part} tau2 / s^2`, a.tau2 / (s * s), R.tau2);
      assert.equal(a.df, R.df, `${part} df`);
      ref.treatments.forEach((t, i) => {
        compare(bad, `${part} P-score ${t}`, a.pScore[t], R.pScore[i]);
        if (i === 0) return;
        compare(bad, `${part} ${t} estimate / s`, a.effects[t].estimate / s, R.estimate[i]);
        compare(bad, `${part} ${t} SE / s`, a.effects[t].se / s, R.se[i]);
        compare(bad, `${part} ${t} CI lower / s`, a.effects[t].ciLo / s, R.ciLo[i]);
        compare(bad, `${part} ${t} CI upper / s`, a.effects[t].ciHi / s, R.ciHi[i]);
      });
    }
    assert.equal(bad.length, 0, `x${s}: ${bad.length} quantities differ from R:\n  ` + bad.join('\n  '));
  });
}

// ---------------------------------------------------------------- (3) the root is a root
test('(3) the Paule-Mandel tau2 solves Q(tau2) = df at every factor', () => {
  const bad = [];
  for (const s of SCALES) {
    const N = engines().AlmMultiplicativeNMA;
    const d = N._buildDesign(ref.rows.map(r => ({ trtA: r.trtA, trtB: r.trtB, yi: r.yi * s, sei: r.sei * s })), ref.treatments);
    const t2 = N._tau2_PM(d.X, d.y, d.v), Q = N._fitWLS(d.X, d.y, d.v, t2).Q, df = d.y.length - d.p;
    if (!(t2 > 0 && Math.abs(Q - df) <= TOL * df)) bad.push(`x${s}: tau2 ${t2}, Q(tau2) = ${Q}, df = ${df}`);
  }
  assert.equal(bad.length, 0, bad.join('\n'));
});

// ---------------------------------------------------------------- (4) the bracket starts at the data's scale
// SEs of 1e-6 with effects of order 1: tau2 ~ 1e-1 is 1e11 times the mean sampling variance, so a bracket that grows from
// the mean variance needs ~37 doublings; one that started at max(0.01, Q/df) mis-scaled it.
// SEs of 1e-40 (tau2 / v ~ 1e79) are fitted too, as on main: the random-effects fit is rescaled by its own variances when
// tau2 >> v (Codex/agy review of #827 head 8f4d5557, which refused them as "singular").
test('(4) very precise studies with large heterogeneity: the bracket starts at the data scale, the root is found', () => {
  const N = engines().AlmMultiplicativeNMA;
  const d = N._buildDesign(ref.rows.map(r => ({ trtA: r.trtA, trtB: r.trtB, yi: r.yi, sei: 1e-6 })), ref.treatments);
  let t2, err;
  try { t2 = N._tau2_PM(d.X, d.y, d.v); } catch (e) { err = e; }
  assert.ok(!err, `refused: ${err && err.message}`);
  const Q = N._fitWLS(d.X, d.y, d.v, t2).Q, df = d.y.length - d.p;
  assert.ok(t2 > 0 && Math.abs(Q - df) <= TOL * df, `tau2 ${t2}, Q(tau2) = ${Q}, df = ${df}`);
  const d40 = N._buildDesign(ref.rows.map(r => ({ trtA: r.trtA, trtB: r.trtB, yi: r.yi, sei: 1e-40 })), ref.treatments);
  const t40 = N._tau2_PM(d40.X, d40.y, d40.v), Q40 = N._fitWLS(d40.X, d40.y, d40.v, t40).Q;
  assert.ok(t40 > 0 && Math.abs(Q40 - df) <= TOL * df, `SEs 1e-40: tau2 ${t40}, Q(tau2) = ${Q40}, df = ${df}`);
  assert.ok(Math.abs(t40 - t2) <= 1e-6 * t2, `SEs 1e-40 and 1e-6 give the same tau2 to 1e-6: ${t40} vs ${t2}`);
  const c40 = engines(), r40 = c40.AlmTransportedNMA.run({ studies: ref.rows.map(r => ({ label: r.study, cov: { age: r.age } })),
    rows: ref.rows.map((r, i) => ({ trtA: r.trtA, trtB: r.trtB, yi: r.yi, sei: 1e-40, study: i, _label: r.study })),
    treatments: ref.treatments, target: ref.target, higherIsBetter: true });
  assert.equal(r40.ok, true, `transported NMA, SEs 1e-40: ${r40.error}`);
});
