// effect-size-converter/dominance.js against R: effsize 0.8.1 cliff.delta (default algorithm and return.dm = TRUE),
// VD.A, cohen.d, and the definitions written out in base R (effect-size-converter/validate/dominance-reference.R, .json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const D = require(join(root, 'effect-size-converter', 'dominance.js'));
const ref = JSON.parse(readFileSync(join(root, 'effect-size-converter', 'validate', 'dominance-reference.json'), 'utf8'));
const nn = (x) => (x === 'NaN' || x === null ? NaN : x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : x);
const rel = (a, b) => { b = nn(b); if (a === b || (Number.isNaN(a) && Number.isNaN(b))) return 0; return Math.abs(a - b) / Math.max(1, Math.abs(b)); };
const opts = (c) => ({ confLevel: c.conf, unbiased: c.unbiased, normal: c.normal });
const KEYS = [['estimate', 'estimate'], ['lower', 'lower'], ['upper', 'upper'], ['variance', 'var']];

test('reference: 83 pairs of groups, 664 cliff.delta calls, 83 VD.A calls, 498 cohen.d calls from effsize 0.8.1', () => {
  assert.equal(Object.keys(ref.sets).length, 83); assert.equal(ref.cliff.length, 664); assert.equal(ref.vda.length, 83); assert.equal(ref.cohen.length, 498);
  assert.match(ref.provenance.versions.effsize, /^0\.8\.1/);
  assert.ok(ref.cliff.every((c) => !c.partition.error && !c.matrix.error && !c.own.error));
});

test('Cliff\'s delta, variance and both limits equal effsize with return.dm = TRUE and the definitions in base R (664 calls)', () => {
  let worst = 0;
  for (const c of ref.cliff) {
    const s = ref.sets[c.set], r = D.cliffDelta(s.x, s.y, opts(c));
    for (const src of ['matrix', 'own']) for (const [mine, theirs] of KEYS) {
      const d = rel(r[mine], c[src][theirs]); worst = Math.max(worst, d);
      assert.ok(d < 1e-11, `${c.set} ${src} ${mine}: ${r[mine]} vs ${c[src][theirs]}`);
    }
    assert.equal(r.magnitude, c.matrix.magnitude, c.set);
    assert.equal(r.greater + r.less + r.ties, s.x.length * s.y.length);
  }
  assert.ok(worst < 1e-12, String(worst));
});

test('effsize\'s default algorithm prints another variance and interval in 128 of 664 calls (16 of 83 data sets); the estimate is unaffected', () => {
  let differ = 0, lo = Infinity, hi = 0; const sets = new Set();
  for (const c of ref.cliff) {
    assert.ok(rel(nn(c.partition.estimate), c.matrix.estimate) < 1e-14, c.set);
    const ratio = c.partition.var / c.matrix.var;
    if (Math.abs(ratio - 1) > 1e-9) { differ++; sets.add(c.set); lo = Math.min(lo, ratio); hi = Math.max(hi, ratio); }
  }
  assert.equal(differ, 128); assert.equal(sets.size, 16);
  assert.ok(lo > 0.27 && lo < 0.2702 && hi > 1.39 && hi < 1.4, `${lo} ${hi}`);       // variance from 27% to 140% of the formula's value
  // no ties are needed: 1, 3, ..., 19 against 2, 4, ..., 20
  const c = ref.cliff.find((q) => q.set === 'interleaved' && q.conf === 0.95 && q.unbiased && !q.normal);
  assert.deepEqual(ref.sets.interleaved.x, [1, 3, 5, 7, 9, 11, 13, 15, 17, 19]); assert.deepEqual(ref.sets.interleaved.y, [2, 4, 6, 8, 10, 12, 14, 16, 18, 20]);
  assert.ok(Math.abs(c.partition.var / c.matrix.var - 0.8556) < 1e-4);
  const r = D.cliffDelta(ref.sets.interleaved.x, ref.sets.interleaved.y, {});
  assert.ok(Math.abs(r.estimate + 0.1) < 1e-15 && rel(r.variance, c.own.var) < 1e-13);
  // the first group of the fault: a disjoint, a fully tied and a Likert-type pair never trigger it
  for (const q of ref.cliff) if (/^(likert|disjoint|all\.equal|two\.)/.test(q.set)) assert.ok(rel(nn(q.partition.var), q.matrix.var) < 1e-12, q.set);
});

test('the page reproduces what the default call prints, in all 664 calls, so it can quote R exactly', () => {
  let worst = 0;
  for (const c of ref.cliff) {
    const s = ref.sets[c.set], r = D.cliffDeltaRDefault(s.x, s.y, opts(c));
    for (const [mine, theirs] of KEYS) { const d = rel(r[mine], c.partition[theirs]); worst = Math.max(worst, d); assert.ok(d < 1e-11, `${c.set} ${mine}: ${r[mine]} vs ${c.partition[theirs]}`); }
  }
  assert.ok(worst < 1e-12, String(worst));
  // input order does not matter (R sorts first)
  const a = D.cliffDeltaRDefault([9, 1, 5, 3, 7], [2, 8, 4, 6], {}), b = D.cliffDeltaRDefault([1, 3, 5, 7, 9], [2, 4, 6, 8], {});
  assert.deepEqual(a, b);
});

test('Vargha-Delaney A equals VD.A and the Wilcoxon statistic over n1 n2 exactly; the size label follows from 2A - 1', () => {
  for (const c of ref.vda) {
    const s = ref.sets[c.set], r = D.vdA(s.x, s.y);
    assert.equal(r.estimate, c.estimate, c.set); assert.ok(Math.abs(r.estimate - c.wilcox) < 1e-15, c.set); assert.equal(r.magnitude, c.magnitude, c.set);
    assert.ok(Math.abs((D.cliffDelta(s.x, s.y, {}).estimate + 1) / 2 - r.estimate) < 1e-15, c.set);
  }
});

test('Cohen\'s d, Hedges\' g and Glass\'s Delta equal cohen.d (estimate, limits, variance, standard deviation); no-spread cases are refused where R prints NaN or Inf', () => {
  let worst = 0, refused = 0, compared = 0;
  for (const c of ref.cohen) {
    const s = ref.sets[c.set], o = { confLevel: c.conf, pooled: c.kind !== 'glass', hedges: c.kind === 'g' };
    if (!Number.isFinite(nn(c.estimate))) { assert.throws(() => D.cohenD(s.x, s.y, o), (e) => e.refusal === true && /no spread/.test(e.message), c.set); assert.equal(c.sd, 0); refused++; continue; }
    const r = D.cohenD(s.x, s.y, o); compared++;
    for (const [mine, theirs] of [...KEYS, ['sd', 'sd']]) { const d = rel(r[mine], c[theirs]); worst = Math.max(worst, d); assert.ok(d < 1e-11, `${c.set} ${c.kind} ${mine}: ${r[mine]} vs ${c[theirs]}`); }
    assert.equal(r.magnitude, c.magnitude, `${c.set} ${c.kind}`);
  }
  assert.equal(refused, 8); assert.equal(compared, 490); assert.ok(worst < 1e-12, String(worst));
});

test('groups that do not overlap: delta is 1 or -1, the outer limit is set to it and a note says the interval is approximate', () => {
  for (const c of ref.cliff.filter((q) => /^disjoint/.test(q.set))) {
    const s = ref.sets[c.set], r = D.cliffDelta(s.x, s.y, opts(c));
    assert.equal(Math.abs(r.estimate), 1); assert.equal(r.estimate === 1 ? r.upper : r.lower, r.estimate);
    assert.match(r.notes.join(' '), /do not overlap/); assert.match(c.matrix.warnings, /fully disjoint/);
  }
  const eq = D.cliffDelta(ref.sets['all.equal'].x, ref.sets['all.equal'].y, {});
  assert.equal(eq.estimate, 0); assert.equal(eq.variance, 0); assert.match(eq.notes.join(' '), /no width/);
});

test('own Student t and normal quantiles agree with R through the intervals at 90, 95 and 99 percent; known values', () => {
  assert.ok(Math.abs(D._qnormUpper(0.025) - 1.959963984540054) < 1e-13);
  assert.ok(Math.abs(D._qtUpper(0.025, 18) - 2.10092204024096) < 1e-12);       // qt(0.975, 18)
  assert.ok(Math.abs(D._qtUpper(0.025, 1) - 12.706204736174694) < 1e-10);
});

test('input reading: spaces, new lines, semicolons and "1, 2, 3" are read; decimal commas, text and too few values are refused', () => {
  assert.deepEqual(D.parseValues('1 2\n3;4,\t5e-1 -6 .5', 'Group 1'), [1, 2, 3, 4, 0.5, -6, 0.5]);
  assert.deepEqual(D.parseValues('1, 2, 3', 'Group 1'), [1, 2, 3]);
  for (const bad of ['1,5 2,5', '1 two 3', '', '1 2 NA', '0x10', '1 Infinity']) assert.throws(() => D.parseValues(bad, 'Group 2'), (e) => e.refusal === true && /Group 2/.test(e.message), bad);
  assert.throws(() => D.cliffDelta([1], [1, 2], {}), (e) => e.refusal === true);
  assert.throws(() => D.cliffDelta([1, 2], [1, NaN], {}), (e) => e.refusal === true);
  assert.throws(() => D.cliffDelta([1, 2], [1, 2], { confLevel: 0.99999 }), (e) => e.refusal === true);
  assert.throws(() => D.cliffDelta([1, 2], [1, 2], { confLevel: 0.4 }), (e) => e.refusal === true);
  assert.equal(D.vdA([5], [1, 2, 3]).estimate, 1);
});

test('R code: asks effsize for the dominance matrix and carries every option', () => {
  const code = D.rCode([1, 2, 3], [2, 3, 4.5], { confLevel: 0.9, unbiased: false, normal: true, pooled: true, hedges: true });
  assert.match(code, /cliff\.delta\(x, y, conf\.level = 0\.9, use\.unbiased = FALSE, use\.normal = TRUE, return\.dm = TRUE\)/);
  assert.match(code, /VD\.A\(x, y\)/); assert.match(code, /cohen\.d\(x, y, hedges\.correction = TRUE, conf\.level = 0\.9\)/); assert.match(code, /y <- c\(2, 3, 4\.5\)/);
  assert.match(D.rCode([1, 2], [3, 4], { confLevel: 0.95, unbiased: true, normal: false, pooled: false, hedges: false }), /cohen\.d\(x, y, pooled = FALSE\)/);
});
