// Pins for the HTA page's network meta-regression (NetworkMetaAnalysis.runNetworkMetaRegression) and NMA threshold
// analysis (ThresholdAnalysis.phillippoThreshold): bug classes from the 23 Dec 2026 audit registers of the R network
// meta-analysis packages (multinma register rows in brackets; gemtc/BUGSnet ids as G/B) that these engines do not
// show on these inputs, with the reference treatment given by name. (The "Auto" reference had a row-order fault of
// its own: see hta-nma-auto-reference-row-order.test.mjs in its pull request.) The R claims are not re-tested here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE } from './_hta_load.mjs';

const require = createRequire(import.meta.url);
const AlmTail = require('../../../../shared/upper-tail.js');
const { NetworkMetaAnalysis } = loadHTA([...CORE, 'engine/nma.js'], ['NetworkMetaAnalysis'], { AlmTail });
const near = (a, b, what, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(a)), `${what}: ${a} vs ${b}`);

const ARMS = [['s1', 'A', 10, 100, 50], ['s1', 'B', 20, 100, 50], ['s2', 'A', 12, 100, 60], ['s2', 'B', 30, 100, 60], ['s3', 'A', 3, 50, 40], ['s3', 'B', 5, 50, 40],
  ['s4', 'A', 9, 90, 70], ['s4', 'B', 31, 90, 70], ['s5', 'A', 9, 90, 45], ['s5', 'C', 25, 90, 45], ['s6', 'A', 10, 80, 65], ['s6', 'C', 25, 80, 65],
  ['s7', 'A', 10, 80, 35], ['s7', 'C', 15, 80, 35], ['s8', 'B', 20, 80, 35], ['s8', 'C', 25, 80, 35], ['s9', 'B', 22, 80, 62], ['s9', 'C', 35, 80, 62], ['s10', 'B', 22, 80, 52], ['s10', 'C', 30, 80, 52]];
const REV = ARMS.map((_, i) => ARMS.length - 1 - i), SHUF = [5, 4, 0, 1, 19, 18, 9, 8, 2, 3, 13, 12, 7, 6, 10, 11, 17, 16, 15, 14];
// effect of every treatment against A at covariate value `at` (in the units of the fit), SEs, and interactions
function nmr(o = {}) {
  const nm = o.nm || (x => x), cs = o.cs || 1, sh = o.sh || 0;
  let d = ARMS.map(r => ({ study: r[0], treatment: nm(r[1]), events: r[2], n: r[3], cov: r[4] * cs + sh }));
  if (o.perm) d = o.perm.map(i => d[i]);
  const e = new NetworkMetaAnalysis({ method: 'frequentist', model: 'fixed', referenceArm: nm(o.ref || 'A') });
  e.setData(d, 'binary');
  const r = e.runNetworkMetaRegression(Object.fromEntries(d.map(x => [x.study, x.cov])), { interaction: o.interaction });
  const at = Object.fromEntries(r.effectsAt(50 * cs + sh).map(x => [x.treatment, x])); at[r.reference] = { mean: 0, se: 0 };
  return { r, at, B: at[nm('B')].mean - at[nm('A')].mean, C: at[nm('C')].mean - at[nm('A')].mean, seB: at[nm('B')].se || at[nm('A')].se, int: r.interactions };
}
for (const interaction of ['treatment', 'common']) {
  const base = nmr({ interaction });
  test(`HTA meta-regression, ${interaction} interaction: row order does not matter [multinma 1, 7, 8; B01]`, () => {
    for (const perm of [REV, SHUF]) { const f = nmr({ interaction, perm }); near(base.B, f.B, 'B vs A'); near(base.C, f.C, 'C vs A'); near(base.seB, f.seB, 'SE'); near(base.r.centre, f.r.centre, 'centre'); near(base.int[0].mean, f.int.find(x => x.treatment === base.int[0].treatment).mean, 'interaction'); }
  });
  test(`HTA meta-regression, ${interaction} interaction: covariate x 1000 or + 5000 [unit rescaling; multinma 6, 77]`, () => {
    const k = nmr({ interaction, cs: 1000 }), s = nmr({ interaction, sh: 5000 });
    near(base.B, k.B, 'x1000 B'); near(base.C, k.C, 'x1000 C'); near(base.seB, k.seB, 'x1000 SE'); near(base.int[0].mean, k.int[0].mean * 1000, 'x1000 interaction');
    near(base.B, s.B, '+5000 B', 1e-7); near(base.C, s.C, '+5000 C', 1e-7); near(base.int[0].mean, s.int[0].mean, '+5000 interaction', 1e-7);
  });
  test(`HTA meta-regression, ${interaction} interaction: names with ":" and brackets and prefix names [multinma 4, 5, 13, 43-47; B03]`, () => {
    for (const map of [{ A: 'Drug A', B: 'Drug AB', C: 'Drug A:[1]' }, { A: 'I', B: 'II', C: 'III' }, { A: 'TNF', B: 'TNFplus', C: 'TNF_plus' }, { A: '1', B: '10', C: '2' }]) {
      const f = nmr({ interaction, nm: x => map[x] }); near(base.B, f.B, JSON.stringify(map)); near(base.C, f.C, JSON.stringify(map)); near(base.seB, f.seB, 'SE');
    }
  });
}
test('HTA meta-regression, one coefficient per treatment: every contrast is the same with reference A, B or C [reference change]', () => {
  const a = nmr({ interaction: 'treatment' }), b = nmr({ interaction: 'treatment', ref: 'B' }), c = nmr({ interaction: 'treatment', ref: 'C' });
  for (const f of [b, c]) { near(a.B, f.B, 'B vs A'); near(a.C, f.C, 'C vs A'); }
  near(a.seB, b.seB, 'SE of B vs A');
});
test('HTA meta-regression: refusals, not silent fits [multinma 25, 71, 88]', () => {
  const run = (cov) => { const d = ARMS.map(r => ({ study: r[0], treatment: r[1], events: r[2], n: r[3] })); const e = new NetworkMetaAnalysis({ method: 'frequentist', model: 'fixed', referenceArm: 'A' }); e.setData(d, 'binary'); return e.runNetworkMetaRegression(cov, { interaction: 'common' }); };
  const all = v => Object.fromEntries(ARMS.map(r => [r[0], typeof v === 'function' ? v(r) : v]));
  assert.throws(() => run(all(50)), /does not vary across studies/);
  assert.throws(() => run(all(r => (r[0] === 's3' ? Infinity : r[4]))), /Study s3: covariate must be a finite number/);
  assert.throws(() => run(all(r => (r[0] === 's3' ? 'old' : r[4]))), /Study s3: covariate must be a finite number/);
  assert.throws(() => run(all(r => (r[0] === 's3' ? true : r[4]))), /Study s3: covariate must be a finite number/);
  assert.throws(() => run({ s1: 50 }), /covariate must be a finite number/);
});

// ---------- NMA threshold ----------
const F = require('../../../../HTA/src/engine/frontierMeta.js');
const TA = new F.ThresholdAnalysis();
const D = [['s1', 'A', 'B', 0.5, 0.2], ['s2', 'A', 'B', 0.7, 0.25], ['s3', 'A', 'C', 0.9, 0.2], ['s4', 'B', 'C', 0.2, 0.3], ['s5', 'A', 'C', 0.6, 0.22], ['s6', 'B', 'C', 0.4, 0.2]];
const thr = (rs, nm = x => x) => {
  const o = TA.phillippoThreshold(rs.map(r => ({ study: r[0], t1: nm(r[1]), t2: nm(r[2]), te: r[3], se: r[4] })), { tau2: 0 });
  return { best: o.currentBest.slice().sort(), eff: Object.fromEntries(o.treatments.map(t => [t.treatment, t.effect])),
    th: Object.fromEntries(o.thresholds.map(t => [t.study, [t.thresholdLower, t.thresholdUpper]])) };
};
test('NMA threshold: row order and the direction a comparison is entered in do not matter; names with ":" and brackets [B01, B03; multinma 13]', () => {
  // (a renaming that keeps the alphabetical order: each threshold is reported for the study's comparison as oriented
  // by label order, and the row names that orientation, so another order turns the row round, by design)
  const base = thr(D), nm = { A: 'Drug A', B: 'Drug AB', C: 'Drug AB:[1]' };
  for (const [what, o, map] of [['reversed', thr(D.slice().reverse()), x => x], ['swapped', thr(D.map(r => [r[0], r[2], r[1], -r[3], r[4]])), x => x], ['renamed', thr(D, x => nm[x]), x => nm[x]]]) {
    assert.deepEqual(o.best, base.best.map(map).sort(), what);
    for (const t of ['B', 'C']) near(base.eff[t], o.eff[map(t)], `${what} effect ${t}`);
    if (what !== 'swapped') for (const s of Object.keys(base.th)) for (const i of [0, 1])
      assert.ok(base.th[s][i] === o.th[s][i] || Math.abs(base.th[s][i] - o.th[s][i]) < 1e-9, `${what} threshold ${s}`);
  }
});
test('NMA threshold: refusals, not silent fits [multinma 89, 92, 102]', () => {
  const run = rs => TA.phillippoThreshold(rs.map(r => ({ study: r[0], t1: r[1], t2: r[2], te: r[3], se: r[4] })), { tau2: 0 });
  assert.throws(() => run(D.map((r, i) => [i < 2 ? 's1' : r[0], ...r.slice(1)])), /lists the comparison A with B twice/);
  assert.throws(() => run([['s1', 'A', 'B', 0.5, 0.2], ['s2', 'C', 'D', 0.5, 0.2]]), /not connected/);
  assert.throws(() => run(D.map((r, i) => (i ? r : [...r.slice(0, 4), 0]))), /standard error above 0/);
});
