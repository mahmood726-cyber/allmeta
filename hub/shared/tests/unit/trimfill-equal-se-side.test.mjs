// shared/trimfill.js with every standard error equal and no side given.
// The automatic side is the sign of a regression slope on sqrt(vi). With equal SEs that regression has no slope;
// its arithmetic left a slope of rounding size (about 1e-9), and its sign chose the side, so the number of
// imputed studies and the "adjusted" estimate depended on rounding error:
//   yi = -0.37 -0.55 -0.53 -0.40 1.12 0.12 -0.39 0.65, every SE 0.07  ->  side "right", k0 = 1, adjusted 0.0286
//   (side "left" gives k0 = 0, pooled -0.0438).
// R on the same data (webR, meta 8.3-0, metafor 4.8-0):
//   meta::trimfill(metagen(y, se))            stops: "not feasible as all studies have the same precision"
//   metafor::trimfill(rma(y, sei = se))       stops (the side regression is rank deficient)
//   metafor::trimfill(..., side = "left")     k0 = 0;   side = "right": k0 = 1, estimate 0.02857143
// (register of faults in R package meta, row 74: trimfill() stops when all standard errors are equal.)
// Now: no side given and no spread in the SEs -> nothing is imputed, side is null and sideUndetermined is true;
// a side given by the caller is used as before. funnel-plot says trim and fill was not run, limit-ma's
// comparison table refuses its trim-and-fill row, the specification grid keeps its unfilled estimate.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const TF = require('../../../../shared/trimfill.js');
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

// [yi, se, metafor FE k0 with side = "left", with side = "right", estimate of the side with k0 > 0]
const CASES = [
  [[-0.37, -0.55, -0.53, -0.4, 1.12, 0.12, -0.39, 0.65], 0.07, 0, 1, 0.028571428571428577],
  [[0.53, -0.41, 1.39, -0.52, -0.05, 0.26, -0.51], 0.07, 0, 1, 0.20166666666666666],
  [[-0.51, -0.01, 1.04, -0.55, 1.08, -0.52, 1.27], 0.17, 1, 0, 0.08833333333333337],
  [[1.2, 0.58, 0.76, -0.44, 0.68, 0.92, 0.57], 0.17, 2, 0, 0.4300000000000001],
];

test('equal SEs, no side: nothing is imputed and the result says the side is undetermined', () => {
  for (const [yi, se] of CASES) {
    const vi = yi.map(() => se * se);
    for (const opts of [{ method: 'FE' }, { method: 'DL' }, { method: 'PM' }, { method: 'REML' }, { method: 'DL', maCommon: true }]) {
      const r = TF.trimAndFill(yi, vi, opts), tag = `${JSON.stringify(opts)} se ${se} k ${yi.length}`;
      assert.equal(r.sideUndetermined, true, tag);
      assert.equal(r.side, null, tag);
      assert.equal(r.k0, 0, tag);
      assert.deepEqual(r.imputed, [], tag);
      const pooled = globalThis.AlmMaCore.pool(yi, vi, { method: opts.method });
      assert.ok(Math.abs(r.mu - pooled.mu) < 1e-12 && Math.abs(r.se - pooled.se) < 1e-12, tag + ' estimate is the unfilled one');
    }
  }
});

test('equal SEs, 4000 random inputs: the automatic side never comes from rounding', () => {
  let seed = 20261224; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let it = 0; it < 4000; it++) {
    const k = 3 + Math.floor(rnd() * 12), se = Math.round((0.01 + rnd() * 2) * 1000) / 1000;
    const yi = Array.from({ length: k }, () => Math.round((rnd() * 2 - 0.6) * 100) / 100), vi = yi.map(() => se * se);
    // SEs that are equal in exact arithmetic but were computed (so can differ in the last bit) count as equal too.
    const vj = it % 2 ? vi : yi.map((_, i) => (se * (1 + i) / (1 + i)) ** 2);
    for (const opts of [{ method: 'FE' }, { method: 'DL', maCommon: true }]) {
      const r = TF.trimAndFill(yi, vj, opts);
      assert.equal(r.sideUndetermined, true, `k ${k} se ${se}`);
      assert.equal(r.imputed.length, 0);
    }
  }
});

test('equal SEs with a side chosen by the caller: as metafor::trimfill(side = )', () => {
  for (const [yi, se, k0Left, k0Right, est] of CASES) {
    const vi = yi.map(() => se * se);
    const L = TF.trimAndFill(yi, vi, { method: 'FE', side: 'left' }), R = TF.trimAndFill(yi, vi, { method: 'FE', side: 'right' });
    assert.equal(L.k0, k0Left); assert.equal(R.k0, k0Right);
    assert.ok(!L.sideUndetermined && !R.sideUndetermined);
    const filled = k0Left > 0 ? L : R;
    assert.ok(Math.abs(filled.mu - est) < 1e-9, `filled estimate ${filled.mu} vs metafor ${est}`);
  }
});

test('unequal SEs: unchanged (BCG log risk ratios; metafor FE: side right, k0 4, estimate -0.2921766198)', () => {
  const yi = [-0.8893, -1.5854, -1.3481, -1.4416, -0.2175, -0.7861, -1.6209, 0.012, -0.4694, -1.3713, -0.3394, 0.4459, -0.0173];
  const se = [0.5706, 0.4411, 0.6445, 0.1414, 0.2263, 0.0831, 0.4722, 0.0632, 0.2375, 0.2702, 0.1114, 0.7297, 0.2672];
  const r = TF.trimAndFill(yi, se.map((s) => s * s), { method: 'FE' });
  assert.ok(!r.sideUndetermined);
  assert.equal(r.side, 'right'); assert.equal(r.k0, 4);                 // metafor::trimfill(rma(yi, sei = se, method = "FE"))
  assert.ok(Math.abs(r.mu - -0.2921766198) < 1e-9, String(r.mu));
});

test('funnel-plot: with equal SEs trim and fill is reported as not run, and no imputed point is drawn', () => {
  const data = CASES[0][0].map((y, i) => `S${i + 1}, ${y}, ${CASES[0][1]}`).join('\n');
  const p = loadPage('funnel-plot/index.html', {
    shared: ['shared/ma-core.js', 'shared/trimfill.js', 'shared/doi-lfk.js'],
    pick: (s) => s.includes('"funnel-plot-v1"') && s.includes('function render()'),
    storage: { 'funnel-plot-v1': JSON.stringify({ data, center: 'fe', nullVal: '0', title: 't', effect: 'Effect' }) },
  });
  const stats = text(p.el('stats-wrap').innerHTML), svg = p.el('svg-host').innerHTML;
  assert.match(stats, /Trim-and-fill.*not run.*same standard error/i, stats);
  assert.doesNotMatch(stats, /imputed \((left|right)\)|Adjusted FE/, stats);
  assert.doesNotMatch(svg, /stroke-dasharray="2,1\.5"/, 'no imputed marker');
  assert.equal(p.ctx._almLastTrimFill(), null, 'nothing to export as a trim-and-fill result');
});

test('limit-ma comparison table: the trim-and-fill row is refused with equal SEs, with the reason', () => {
  const ctx = vm.createContext({ console, Math, Number, Array, Object, JSON, Error, structuredClone });
  ctx.globalThis = ctx;
  for (const f of ['shared/ma-core.js', 'shared/trimfill.js', 'limit-ma/plus-opt.js', 'limit-ma/plus-selmodel.js', 'limit-ma/plus.js'])
    vm.runInContext(read(f), ctx, { filename: f });
  const [yi, se] = CASES[0];
  const r = ctx.AlmLimitPlus.compute({ te: yi, se: yi.map(() => se) }, null);
  assert.equal(r.trimfill.status, 'refused');
  assert.equal(r.trimfill.reason, 'equal-standard-errors-no-side');
  // unequal SEs: still calculated
  const ok = ctx.AlmLimitPlus.compute({ te: yi, se: yi.map((_, i) => 0.05 + 0.03 * i) }, null);
  assert.equal(ok.trimfill.status, 'ok');
});

test('specification grid (shared/spec-collapse.js): its stated convention for equal SEs, side "left", is unchanged', () => {
  const SC = require('../../../../shared/spec-collapse.js');
  globalThis.AlmTrimFill = TF;
  // spec-collapse/tests/R1.test.cjs: five studies, every SE 0.2; its R check calls trimfill(..., side = "left").
  const studies = [-0.45, -0.12, 0.03, 0.26, 0.61].map((est, i) => ({ est, se: 0.2, label: 'S' + (i + 1) }));
  const filled = SC.buildSpecs(studies).filter((s) => s.trimfill);
  assert.ok(filled.length >= 18);
  for (const s of filled) assert.equal(s.side, 'left');
  // same numbers as an explicit left-side call
  const yi = studies.map((s) => s.est), vi = studies.map((s) => s.se * s.se);
  for (const m of ['DL', 'PM', 'REML']) {
    const want = TF.trimAndFill(yi, vi, { method: m, side: 'left' }), got = filled.find((s) => s.estimator === m && s.outlier === 'none');
    assert.equal((got.imputed || []).length, want.k0, m);
  }
});
