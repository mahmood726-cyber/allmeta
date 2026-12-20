// heterogeneity/robust-het-panel.js against R: altmeta 4.4 metahet.base / metahet, the same quantities solved to full
// precision in base R, simulated p-values and bootstrap limits (heterogeneity/validate/robust-het-reference.R, .json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const R = require(join(root, 'heterogeneity', 'robust-het-panel.js'));
const ref = JSON.parse(readFileSync(join(root, 'heterogeneity', 'validate', 'robust-het-reference.json'), 'utf8'));
const nn = (x) => (x === 'NaN' || x === null ? NaN : x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : x);
// p-values are compared in relative terms; only where R itself prints exactly 0 (1 - pchisq() in the far tail) may the page be a tiny positive number
const pClose = (page, r, tol) => { r = nn(r); return r === 0 ? page >= 0 && page < 1e-15 : rel(page, r) < tol; };
const rel = (a, b) => { a = nn(a); b = nn(b); if (a === b || (Number.isNaN(a) && Number.isNaN(b))) return 0; return Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300); };
const ALL = ['mean', 'median', ...R.KEYS];
const data = (name) => [ref.sets[name].y, ref.sets[name].s2];
// "identical": all estimates equal, so Q, Qr and what follows from them are rounding noise (1e-31) in both programs
const NOISE = new Set(['identical']);

test('reference: 56 data sets from altmeta 4.4, with p-values, enumerated and resampled bootstrap limits', () => {
  assert.equal(Object.keys(ref.sets).length, 56); assert.equal(ref.base.length, 56); assert.equal(ref.p.length, 24);
  assert.equal(ref.enumerated.length, 22); assert.equal(ref.boot.length, 6); assert.equal(ref.metahet.length, 3);
  assert.match(ref.provenance.versions.altmeta, /^4\.4/);
  assert.ok(ref.base.every((b) => !b.altmeta.error));
});

test('all twelve measures, weighted mean and weighted median equal the full-precision R solution (56 sets)', () => {
  let worst = 0;
  for (const b of ref.base) {
    if (NOISE.has(b.set)) continue;
    const m = R.measures(...data(b.set));
    for (const k of ALL) { const d = rel(m[k], b.exact[k]); worst = Math.max(worst, d); assert.ok(d < 1e-11, `${b.set} ${k}: ${m[k]} vs ${b.exact[k]}`); }
    assert.ok(Math.abs(R._pchisqUpper(m.Q, m.k - 1) - b.pQ) <= 1e-12 * Math.max(b.pQ, 1e-3), `${b.set} chi-square p`);
  }
  assert.ok(worst < 1e-12, String(worst));
  const id = R.measures(...data('identical')); assert.ok(id.Q < 1e-28 && id.tau2DL === 0 && id.tau2r === 0 && id.tau2m === 0);
});

test('measuresR reproduces what metahet.base prints in every set, so the page can quote R exactly', () => {
  let worst = 0;
  for (const b of ref.base) {
    if (NOISE.has(b.set)) continue;
    const r = R.measuresR(...data(b.set));
    for (const k of ALL) { const d = rel(r[k], b.altmeta[k]); worst = Math.max(worst, d); assert.ok(d < 1e-10, `${b.set} ${k}: ${r[k]} vs ${b.altmeta[k]}`); }
  }
  assert.ok(worst < 1e-12, String(worst));
});

test('what altmeta prints against the solution of its own equations: fine for Q and Qr, approximate for the median-based and tau2 values, wrong on small units', () => {
  const by = (set) => ref.base.find((b) => b.set === set);
  // Q, H, I2, tau2 (DL), Qr: identical; Hr and Ir2 differ only through pi = 3.14159
  for (const b of ref.base) {
    if (NOISE.has(b.set)) continue;
    for (const k of ['mean', 'Q', 'H', 'I2', 'tau2DL', 'Qr']) assert.ok(rel(b.altmeta[k], b.exact[k]) < 1e-12, `${b.set} ${k}`);
    assert.ok(rel(b.altmeta.Hr, b.exact.Hr) < 5e-7, b.set);
  }
  // ordinary scales: third or fourth digit
  const hip = by('dat.hipfrac');
  assert.ok(Math.abs(hip.altmeta.tau2r / hip.exact.tau2r - 1.00139) < 1e-4 && Math.abs(hip.altmeta.tau2m / hip.exact.tau2m - 1.00404) < 1e-4);
  let third = 0; for (const b of ref.base) if (!/thousandths|x100|per100000|rd$|identical|dominant/.test(b.set) && ['tau2r', 'tau2m'].some((k) => rel(b.altmeta[k], b.exact[k]) > 1e-4)) third++;
  assert.ok(third >= 10, String(third));
  // BCG risk differences, a natural small scale: tau2.r 17% too large, tau2.m 2.9 times the solution
  const rd = by('bcg.rd');
  assert.ok(Math.abs(rd.altmeta.tau2r / rd.exact.tau2r - 1.1695) < 1e-3, String(rd.altmeta.tau2r / rd.exact.tau2r));
  assert.ok(Math.abs(rd.altmeta.tau2m / rd.exact.tau2m - 2.854) < 1e-2, String(rd.altmeta.tau2m / rd.exact.tau2m));
  // the same data in thousandths: R prints tau2.m = 0 (and tau2.r = 0 once) although heterogeneity is plain, and Qm moves by percent
  for (const s of ['bcg', 'dat.aex', 'sim3', 'outlier1', 'hackshaw1998']) {
    const t = by(`${s}.thousandths`), o = by(s);
    assert.equal(t.altmeta.tau2m, 0, s); assert.ok(o.exact.tau2m > 0 && rel(t.exact.tau2m * 1e6, o.exact.tau2m) < 1e-9, s);
    assert.ok(rel(t.exact.Qm, o.exact.Qm) < 1e-10, `${s}: Qm does not depend on the unit`);
  }
  assert.equal(by('hackshaw1998.thousandths').altmeta.tau2r, 0);
  assert.ok(rel(by('sim3.thousandths').altmeta.Qm, by('sim3.thousandths').exact.Qm) > 0.04);
  // the weighted median: R's smoothed equation solved tightly is still not the weighted median (smoothing scale 0.0001)
  const med = ref.median.find((q) => q.set === 'bcg');
  assert.ok(Math.abs(med['smoothed.tight'] - med.exact) > 1e-4 && Math.abs(med['smoothed.tight'] - med.exact) < 2e-4);
  const even = ref.median.find((q) => q.set === 'equal.weights.even'); assert.ok(Math.abs(even['smoothed.tight'] - even.exact) < 1e-12);
});

test('the search bound of tau2.m can lie below the solution: R then prints 0 (two studies)', () => {
  const y = [0, 0.52], v = [0.04, 0.04], m = R.measures(y, v), r = R.measuresR(y, v);
  assert.ok(Math.abs(m.Qm - 2.6) < 1e-12);
  assert.ok(m.tau2m > 0.0661 && m.tau2m < 0.0662); assert.ok(r.tau2mBound > m.tau2m);          // here the bound is high enough
  const y2 = [0, 0.88], v2 = [0.17, 0.2], m2 = R.measures(y2, v2), r2 = R.measuresR(y2, v2);
  const rb = ref.base.find((q) => q.set === 'two.bound'); assert.deepEqual(ref.sets['two.bound'], { y: y2, s2: v2 });
  assert.equal(rb.altmeta.tau2m, 0); assert.ok(Math.abs(rb.exact.tau2m - m2.tau2m) < 1e-14 && Math.abs(m2.tau2m - 0.0957190137925) < 1e-12 && Math.abs(r2.tau2mBound - 0.0860471199479) < 1e-12);
  assert.ok(m2.tau2m > 0 && r2.tau2mBound < m2.tau2m, `${m2.tau2m} ${r2.tau2mBound}`); assert.equal(r2.tau2m, 0);
  // the equation the page solves: sum sqrt(1 + w tau2) = Qm sqrt(pi/2)
  const lhs = v2.reduce((s, vi) => s + Math.sqrt(1 + m2.tau2m / vi), 0); assert.ok(Math.abs(lhs - m2.Qm * Math.sqrt(Math.PI / 2)) < 1e-13);
});

test('p-values of Q, Qr and Qm agree with 20,000 simulations in R within simulation error (24 sets); Q also with chi-square', () => {
  let worst = 0, n = 0;
  for (const o of ref.p) {
    const p = R.pValues(...data(o.set), { B: 40000 });
    assert.ok(pClose(p.pQtheory, o.pQtheory, 1e-10), `${o.set}: pQtheory ${p.pQtheory} against R ${o.pQtheory}`);
    for (const k of ['pQ', 'pQr', 'pQm']) {
      const se = Math.sqrt(p[k] * (1 - p[k]) / p.B + o[k] * (1 - o[k]) / o.B) + 2e-5, z = Math.abs(p[k] - o[k]) / se; worst = Math.max(worst, z); n++;
      assert.ok(z < 4, `${o.set} ${k}: ${p[k]} vs ${o[k]} (z ${z})`);
    }
    assert.ok(Math.abs(p.pQ - p.pQtheory) < 4 * p.seQ + 5e-5, `${o.set}: simulated p of Q against chi-square`);
  }
  assert.equal(n, 72); assert.ok(worst < 3.5, String(worst));
});

test('same seed, same numbers; another seed, other numbers within simulation error', () => {
  const [y, v] = data('dat.lcj');
  const a = R.pValues(y, v, { B: 5000, seed: 11 }), b = R.pValues(y, v, { B: 5000, seed: 11 }), c = R.pValues(y, v, { B: 5000, seed: 12 });
  assert.deepEqual(a, b); assert.notEqual(a.pQr, c.pQr); assert.ok(Math.abs(a.pQr - c.pQr) < 0.04);
  const g = R._rng(3); let s = 0, s2 = 0, u = 0; for (let i = 0; i < 200000; i++) { const z = g.normal(); s += z; s2 += z * z; u += g.unif(); }
  assert.ok(Math.abs(s / 200000) < 0.01 && Math.abs(s2 / 200000 - 1) < 0.012 && Math.abs(u / 200000 - 0.5) < 0.003);
});

test('up to 6 studies: the percentile limits over all k^k resamples equal R\'s enumeration at 90, 95 and 99 percent (22 sets)', () => {
  let worst = 0, n = 0;
  for (const o of ref.enumerated) {
    if (NOISE.has(o.set)) continue;
    for (const [level, key] of [[0.95, 'q95'], [0.9, 'q90'], [0.99, 'q99']]) {
      const b = R.bootstrap(...data(o.set), { level });
      assert.equal(b.exact, true); assert.equal(b.resamples, o.resamples); assert.equal(b.seed, null);
      for (const k of R.KEYS) for (const [mine, theirs] of [[b.intervals[k].lower, o[key][k][0]], [b.intervals[k].upper, o[key][k][1]]]) {
        const d = rel(mine, theirs); n++; if (o.set !== 'dominant.study') worst = Math.max(worst, d);
        assert.ok(d < (o.set === 'dominant.study' ? 1e-8 : 1e-11), `${o.set} ${key} ${k}: ${mine} vs ${theirs}`);     // one study with 10^4 times the weight: ill-conditioned
      }
    }
  }
  assert.equal(n, 21 * 3 * 12 * 2); assert.ok(worst < 1e-12, String(worst));
  // a resample made of one study only has Q = 0: I2 is -Inf there, as in R, and the limits stay defined
  const two = R.bootstrap(...data('two.equal'), {}); assert.equal(two.resamples, 4); assert.equal(two.intervals.I2.lower, -Infinity);
});

test('more than 6 studies: limits from 10,000 seeded resamples fall in the band of R\'s 20,000-resample bootstrap (6 sets)', () => {
  for (const o of ref.boot) {
    const b = R.bootstrap(...data(o.set), {});
    if (o.k <= 6) { assert.equal(b.exact, true); } else { assert.equal(b.exact, false); assert.equal(b.resamples, 10000); }
    for (const k of R.KEYS) {
      const lo = b.intervals[k].lower, hi = b.intervals[k].upper, lb = o.lowerBand[k].map(nn), ub = o.upperBand[k].map(nn);
      assert.ok(lo >= lb[0] - 1e-12 && lo <= lb[1] + 1e-12, `${o.set} ${k} lower ${lo} not in ${lb}`);
      assert.ok(hi >= ub[0] - 1e-12 && hi <= ub[1] + 1e-12, `${o.set} ${k} upper ${hi} not in ${ub}`);
    }
  }
});

test('what metahet() itself prints with set.seed(1234) and 1,000 resamples is consistent with the page (3 sets)', () => {
  for (const o of ref.metahet) {
    const [y, v] = data(o.set), m = R.measuresR(y, v), p = R.pValues(y, v, { B: 40000 }), b = R.bootstrap(y, v, {});
    for (const [mine, theirs] of [['Q', 'Q'], ['tau2DL', 'tau2_DL'], ['H', 'H'], ['I2', 'I2'], ['Qr', 'Qr'], ['tau2r', 'tau2_r'], ['Hr', 'Hr'], ['Ir2', 'Ir2'], ['Qm', 'Qm'], ['tau2m', 'tau2_m'], ['Hm', 'Hm'], ['Im2', 'Im2']]) {
      assert.ok(rel(m[mine], o[theirs]) < 1e-10, `${o.set} ${mine}`);
      // R's limits come from 1,000 resamples: they must lie inside a generous neighbourhood of the page's
      const ci = o[`ci_${theirs}`].map(nn), w = b.intervals[mine].upper - b.intervals[mine].lower;
      assert.ok(Math.abs(ci[0] - b.intervals[mine].lower) < 0.35 * w + 1e-12 && Math.abs(ci[1] - b.intervals[mine].upper) < 0.35 * w + 1e-12, `${o.set} ${mine} interval ${ci} vs ${b.intervals[mine].lower}, ${b.intervals[mine].upper}`);
    }
    for (const [mine, theirs] of [['pQ', 'p_Q'], ['pQr', 'p_Qr'], ['pQm', 'p_Qm']]) assert.ok(Math.abs(p[mine] - o[theirs]) < 4 * Math.sqrt(o[theirs] * (1 - o[theirs]) / 1000) + 2e-3, `${o.set} ${mine}: ${p[mine]} vs ${o[theirs]}`);
    assert.ok(pClose(p.pQtheory, o.p_Q_theo, 1e-9), `${o.set}: ${p.pQtheory} against R ${o.p_Q_theo}`);   // R's 1 - pchisq() prints 0 in the far tail
  }
  const bcg = ref.metahet.find((o) => o.set === 'bcg'); assert.equal(bcg.p_Q_theo, 0);
  assert.ok(R.pValues(...data('bcg'), { B: 100 }).pQtheory > 1e-27 && R.pValues(...data('bcg'), { B: 100 }).pQtheory < 1e-25);
});

test('weighted median: the balance point; the midpoint when the weights balance over a gap; quantile rule as R type 7', () => {
  assert.deepEqual(R._weightedMedian([3, 1, 2], [1, 1, 1]), { median: 2, lower: 2, upper: 2 });
  assert.deepEqual(R._weightedMedian([1, 2, 3, 4], [1, 1, 1, 1]), { median: 2.5, lower: 2, upper: 3 });
  assert.deepEqual(R._weightedMedian([1, 2, 3], [5, 1, 1]), { median: 1, lower: 1, upper: 1 });
  assert.deepEqual(R._weightedMedian([1, 2, 3], [2, 1, 1]), { median: 1.5, lower: 1, upper: 2 });
  assert.equal(R._quantile7([1, 2, 3, 4, 5], 0.25), 2); assert.equal(R._quantile7([1, 2, 3, 4], 0.5), 2.5); assert.equal(R._quantile7([-Infinity, 1, 2], 0.1), -Infinity);
});

test('bad input is refused; compute() gathers everything and says where R would print something else', () => {
  for (const [y, v] of [[[1], [1]], [[1, 2], [1]], [[1, NaN], [1, 1]], [[1, 2], [1, 0]], [[1, 2], [1, -1]], [[1, 2], [1, Infinity]]]) assert.throws(() => R.measures(y, v), (e) => e.refusal === true);
  assert.throws(() => R.pValues([1, 2], [1, 1], { B: 10 }), (e) => e.refusal === true);
  assert.throws(() => R.bootstrap([1, 2], [1, 1], { level: 1 }), (e) => e.refusal === true);
  const studies = (name) => ref.sets[name].y.map((y, i) => ({ est: y, se: Math.sqrt(ref.sets[name].s2[i]), v: ref.sets[name].s2[i] }));
  const a = R.compute(studies('bcg.rd'), { simulations: 2000, resamples: 500 });
  assert.match(a.notes.join(' '), /altmeta's metahet\(\) prints values that differ/); assert.match(a.notes.join(' '), /τ²m 6\.104e-5 \(here 2\.139e-5\)/);
  const b = R.compute(studies('equal.weights.even'), { simulations: 2000 });
  assert.match(b.notes.join(' '), /every point in it is a weighted median; the midpoint is used/); assert.equal(b.boot.exact, true);
  const c = R.compute(studies('yusuf1985.t6'), { simulations: 2000, resamples: 500 });
  assert.match(c.notes.join(' '), /negative I²/);
  const csv = R.toCSV(a).split('\n');
  assert.equal(csv[0], 'measure,value,ci_lower,ci_upper,p_value,p_simulation_error,value_printed_by_altmeta'); assert.equal(csv.filter((l) => /^(Q|tau2DL|H|I2|Qr|tau2r|Hr|Ir2|Qm|tau2m|Hm|Im2),/.test(l)).length, 12);
  assert.match(R.rScript(a), /library\(altmeta\)[\s\S]*metahet\(y, s2, n\.resam = 1000\)/);
});
