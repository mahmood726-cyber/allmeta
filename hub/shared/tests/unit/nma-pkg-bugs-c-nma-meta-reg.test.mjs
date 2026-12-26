// Pins for nma-meta-reg (shared/nma-meta-regression.js): bug classes from the 23 Dec 2026 audit registers of the
// R network meta-analysis packages (multinma register rows in brackets; gemtc/BUGSnet/nmaINLA ids as G/B/I) that the
// page does not show on these inputs. The R claims themselves are not re-tested here. Each test runs the page's
// engine, never a re-implementation; expected values are closed forms or the same fit after a transformation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const NMR = createRequire(import.meta.url)(fileURLToPath(new URL('../../../../shared/nma-meta-regression.js', import.meta.url)));

const BASE = [['S01', 'A', 'B', -0.30, 0.10, 50], ['S02', 'A', 'B', -0.35, 0.12, 60], ['S03', 'A', 'B', -0.10, 0.11, 40],
  ['S04', 'A', 'C', -0.50, 0.15, 55], ['S05', 'A', 'C', -0.70, 0.14, 65], ['S06', 'A', 'C', -0.20, 0.16, 42],
  ['S07', 'B', 'C', -0.20, 0.13, 52], ['S08', 'B', 'C', -0.31, 0.12, 61], ['S09', 'B', 'C', -0.05, 0.15, 45], ['S10', 'A', 'B', -0.32, 0.10, 70]];
const mk = (rs, f = x => x) => rs.map(r => f({ studyId: r[0], trtA: r[1], trtB: r[2], yi: r[3], sei: r[4], covariate: r[5] }));
const T = ['A', 'B', 'C'];
// every reported number of a fit, flat
function flat(f) {
  const o = { tau2: f.tau2 };
  for (const k of ['beta_at_mean', 'gamma', 'd0']) if (f[k]) for (const t of Object.keys(f[k])) { o[`${k}.${t}`] = f[k][t].estimate; o[`${k}.${t}.se`] = f[k][t].se; }
  for (const p of f.predictions) for (const [key, src] of [['perTreatment', p.perTreatment], ['perComparison', p.perComparison]])
    if (src) for (const t of Object.keys(src)) { o[`p${p.x}.${t}`] = src[t].estimate; o[`p${p.x}.${t}.se`] = src[t].se; }
  return o;
}
function same(a, b, what, { mapKey = k => k, scale = () => 1, tol = 1e-9 } = {}) {
  assert.equal(Object.keys(a).length, Object.keys(b).length, `${what}: number of outputs`);
  for (const k of Object.keys(a)) {
    const kb = mapKey(k); assert.ok(kb in b, `${what}: ${kb} missing`);
    const x = a[k], y = b[kb] * scale(k);
    assert.ok(Math.abs(x - y) <= tol * Math.max(Math.abs(x), 1e-6), `${what}: ${k} ${x} vs ${y}`);
  }
}
const MODELS = [];
for (const method of ['REML', 'ML', 'FE']) for (const model of ['consistency', 'umie']) for (const assumption of ['independent', 'common']) MODELS.push({ method, model, assumption });

for (const o of MODELS) {
  const tag = `${o.method} ${o.model} ${o.assumption}`, opts = { ...o, predictAt: [40, 60] };
  const base = flat(NMR.fit(mk(BASE), T, opts));
  test(`${tag}: row order does not matter [multinma 1, 7, 8; BUGSnet B01]`, () => {
    same(base, flat(NMR.fit(mk(BASE.slice().reverse()), T, opts)), 'reversed');
    same(base, flat(NMR.fit(mk([3, 7, 1, 9, 0, 5, 2, 8, 6, 4].map(i => BASE[i])), T, opts)), 'shuffled');
  });
  test(`${tag}: a row entered the other way round (trtA and trtB swapped, yi negated) is the same row [B01, nmaINLA I02]`, () => {
    same(base, flat(NMR.fit(mk(BASE, r => ({ ...r, trtA: r.trtB, trtB: r.trtA, yi: -r.yi })), T, opts)), 'swapped', { tol: 1e-12 });
  });
  test(`${tag}: names with spaces, ":" and brackets, and names that are prefixes of each other [multinma 4, 5, 13, 43-47; BUGSnet B03]`, () => {
    for (const nm of [{ A: 'Drug A', B: 'Drug AB', C: 'Drug AB:[1]' }, { A: 'I', B: 'II', C: 'III' }, { A: 'TNF', B: 'TNF_plus', C: 'TNFplus' }, { A: '1', B: '10', C: '2' }]) {
      const f = NMR.fit(mk(BASE, r => ({ ...r, trtA: nm[r.trtA], trtB: nm[r.trtB] })), T.map(t => nm[t]), opts);
      // the relabellings keep the alphabetical order of the labels, which UMIE directions follow (as netmetareg)
      same(base, flat(f), JSON.stringify(nm), { mapKey: k => k.replace(/\b([ABC])\b/g, (m, t) => nm[t]), tol: 1e-12 });
    }
  });
  test(`${tag}: covariate in other units (x 1000) or from another origin (+ 5000) [unit rescaling; multinma 6, 77]`, () => {
    const x1000 = flat(NMR.fit(mk(BASE, r => ({ ...r, covariate: r.covariate * 1000 })), T, { ...o, predictAt: [40000, 60000] }));
    same(base, x1000, 'x1000', { mapKey: k => k.replace(/^p40\./, 'p40000.').replace(/^p60\./, 'p60000.'), scale: k => (k.startsWith('gamma') ? 1000 : 1), tol: 1e-7 });
    if (o.model === 'consistency') {   // UMIE is not centred: its d0 is at covariate 0 by definition, so a shift changes d0 (documented)
      const shifted = flat(NMR.fit(mk(BASE, r => ({ ...r, covariate: r.covariate + 5000 })), T, { ...o, predictAt: [5040, 5060] }));
      same(base, shifted, '+5000', { mapKey: k => k.replace(/^p40\./, 'p5040.').replace(/^p60\./, 'p5060.'), tol: 1e-6 });
    }
  });
}

test('independent slopes, two-arm studies: every contrast is the same with reference A, B or C [reference change]', () => {
  const TWO = BASE.slice(0, 9);
  for (const method of ['FE', 'REML', 'ML']) {
    const p = ref => NMR.fit(mk(TWO), [ref, ...T.filter(t => t !== ref)], { method, predictAt: [45] }).predictions[0].perTreatment;
    const a = p('A'), b = p('B'), c = p('C');
    for (const [x, y] of [[a.B.estimate, -b.A.estimate], [a.B.estimate, c.B.estimate - c.A.estimate], [a.C.estimate - a.B.estimate, b.C.estimate], [a.C.estimate, -c.A.estimate]])
      assert.ok(Math.abs(x - y) < 1e-10, `${method}: ${x} vs ${y}`);
    assert.ok(Math.abs(a.B.se - b.A.se) < 1e-10 && Math.abs(a.C.se - c.A.se) < 1e-10);
  }
});

test('a 0/1 covariate: predictions at 0 and 1 are the subgroup means, in any row order [multinma 1]', () => {
  const bin = [['1', 'A', 'B', 1.0, 0.2, 0], ['2', 'A', 'B', 1.2, 0.2, 0], ['3', 'A', 'B', 2.9, 0.2, 1], ['4', 'A', 'B', 3.1, 0.2, 1]];
  for (const order of [[0, 1, 2, 3], [2, 0, 3, 1], [3, 2, 1, 0]]) {
    const f = NMR.fit(mk(order.map(i => bin[i])), ['A', 'B'], { method: 'FE', predictAt: [0, 1] });
    assert.ok(Math.abs(f.predictions[0].perTreatment.B.estimate - 1.1) < 1e-12);
    assert.ok(Math.abs(f.predictions[1].perTreatment.B.estimate - 3.0) < 1e-12);
    assert.ok(Math.abs(f.gamma.B.estimate - 1.9) < 1e-12);
    assert.ok(Math.abs(f.predictions[0].perTreatment.B.se - 0.2 / Math.SQRT2) < 1e-12);
  }
});

test('refusals, not silent fits: constant covariate, unidentified slope, labels that collide after "_" [multinma 13, 71]', () => {
  assert.throws(() => NMR.fit(mk(BASE.map(r => [...r.slice(0, 5), 50])), T, { method: 'FE' }), /Insufficient variation in observed covariate values/);
  assert.throws(() => NMR.fit(mk([['a', 'A', 'B', 1, 0.1, 5], ['b', 'A', 'B', 2, 0.1, 6], ['c', 'A', 'B', 2, 0.1, 7], ['d', 'A', 'C', 2, 0.1, 6]]), T, { method: 'FE' }), /for C not identifiable/);
  assert.throws(() => NMR.fit(mk([['a', 'A', 'A B', 1, 0.1, 5], ['b', 'A', 'A_B', 2, 0.1, 6], ['c', 'A', 'A B', 2, 0.1, 7], ['d', 'A', 'A_B', 2, 0.1, 9]]), ['A', 'A B', 'A_B'], { method: 'FE' }),
    /Number of treatments changes after replacing whitespaces/);
  assert.throws(() => NMR.fit(mk([...BASE, BASE[0]]), T, { method: 'FE' }), /wrong number of comparisons/);   // the same study row twice
});

test('study labels "S:1", "S_1", "S[1]", "S 1" and "s_1" are five studies; labels like "__proto__" are ordinary labels [multinma 13, 14]', () => {
  const rows = mk([['S:1', 'A', 'B', 1, 0.1, 5], ['S_1', 'A', 'C', 2, 0.1, 6], ['S[1]', 'B', 'C', 1.5, 0.1, 7], ['S 1', 'A', 'B', 1.2, 0.1, 8], ['s_1', 'A', 'C', 2, 0.1, 9], ['x', 'B', 'C', 2, 0.1, 3]]);
  assert.equal(NMR.fit(rows, T, { method: 'FE' }).studies, 6);
  const f = NMR.fit(mk([['1', '__proto__', 'constructor', 1, 0.1, 5], ['2', '__proto__', 'constructor', 2, 0.1, 6], ['3', '__proto__', 'constructor', 2, 0.1, 7]]), ['__proto__', 'constructor'], { method: 'FE' });
  assert.ok(Math.abs(f.gamma.constructor.estimate - 0.5) < 1e-12);
});

test('non-finite values are dropped and counted, never fitted; tiny SEs are fitted [multinma 88, 93]', () => {
  const f = NMR.fit(mk([['1', 'A', 'B', 1, 0.1, 5], ['2', 'A', 'B', 2, 0.1, Infinity], ['3', 'A', 'B', 3, 0.1, 7], ['4', 'A', 'B', 3, 0.1, 9], ['5', 'A', 'B', Infinity, 0.1, 9], ['6', 'A', 'B', 1, Infinity, 9]]), ['A', 'B'], { method: 'FE' });
  assert.equal(f.droppedRows.length, 3); assert.equal(f.n, 3);
  const t = NMR.fit(mk([['1', 'A', 'B', 1, 1e-10, 5], ['2', 'A', 'B', 2, 1e-10, 6], ['3', 'A', 'B', 3.5, 1e-10, 7]]), ['A', 'B'], { method: 'REML' });
  assert.equal(t.converged, true); assert.ok(Math.abs(t.gamma.B.estimate - 1.25) < 1e-9); assert.ok(Math.abs(t.tau2 - 1 / 24) < 1e-9);
});

// arm-level input
const ARMS = [['s1', 'A', 10, 100, 50], ['s1', 'B', 20, 100, 50], ['s2', 'A', 12, 100, 60], ['s2', 'B', 30, 100, 60], ['s3', 'A', 0, 50, 40], ['s3', 'B', 5, 50, 40],
  ['s4', 'A', 9, 90, 70], ['s4', 'B', 31, 90, 70], ['s5', 'A', 9, 90, 45], ['s5', 'B', 20, 90, 45], ['s5', 'C', 25, 90, 45], ['s6', 'A', 10, 80, 65], ['s6', 'C', 25, 80, 65],
  ['s7', 'A', 10, 80, 35], ['s7', 'C', 15, 80, 35]].map(a => ({ studyId: a[0], treatment: a[1], events: a[2], n: a[3], covariate: a[4] }));
const armFit = (arms, sm, method, tr = T) => NMR.fit(NMR.armsToContrasts(arms, { type: 'binary', sm }).rows, tr, { method, predictAt: [50] }).predictions[0].perTreatment;

for (const sm of ['OR', 'RR', 'RD']) for (const method of ['FE', 'REML']) {
  test(`arm rows, ${sm}, ${method}: arm order and the reference do not matter, with a three-arm study and a zero cell [G01, B01, I01]`, () => {
    const a = armFit(ARMS, sm, method), r = armFit(ARMS.slice().reverse(), sm, method), b = armFit(ARMS, sm, method, ['B', 'A', 'C']), c = armFit(ARMS, sm, method, ['C', 'A', 'B']);
    for (const [x, y] of [[a.B.estimate, r.B.estimate], [a.B.estimate, -b.A.estimate], [a.B.estimate, c.B.estimate - c.A.estimate], [a.C.estimate - a.B.estimate, b.C.estimate], [a.B.se, r.B.se], [a.B.se, b.A.se]])
      assert.ok(Math.abs(x - y) < 1e-9, `${x} vs ${y}`);
  });
}

test('zero and all-event arms: 0.5 is added to both arms of that study only, and events <-> non-events flips the sign exactly [I01; multinma 51]', () => {
  const z = NMR.armsToContrasts([{ studyId: 'z', treatment: 'A', events: 0, n: 50, covariate: 1 }, { studyId: 'z', treatment: 'B', events: 5, n: 50, covariate: 1 },
    { studyId: 'y', treatment: 'A', events: 50, n: 50, covariate: 1 }, { studyId: 'y', treatment: 'B', events: 45, n: 50, covariate: 1 },
    { studyId: 'w', treatment: 'A', events: 10, n: 50, covariate: 1 }, { studyId: 'w', treatment: 'B', events: 20, n: 50, covariate: 1 }], { type: 'binary', sm: 'OR' }).rows;
  const lor = Math.log((5.5 / 45.5) / (0.5 / 50.5)), se = Math.sqrt(1 / 5.5 + 1 / 45.5 + 1 / 0.5 + 1 / 50.5);
  const sgn = r => (r.trtA === 'A' ? 1 : -1);   // yi is trtB vs trtA
  assert.ok(Math.abs(sgn(z[0]) * z[0].yi - lor) < 1e-12 && Math.abs(z[0].sei - se) < 1e-12);
  assert.ok(Math.abs(sgn(z[1]) * z[1].yi + lor) < 1e-12 && Math.abs(z[1].sei - se) < 1e-12);
  assert.ok(Math.abs(sgn(z[2]) * z[2].yi - Math.log((20 / 30) / (10 / 40))) < 1e-12, 'no correction in a study without a zero cell');
  const flip = ARMS.map(a => ({ ...a, events: a.n - a.events }));
  const a = armFit(ARMS, 'OR', 'FE'), f = armFit(flip, 'OR', 'FE');
  assert.ok(Math.abs(a.B.estimate + f.B.estimate) < 1e-12 && Math.abs(a.C.estimate + f.C.estimate) < 1e-12);
});

test('arm rows: a covariate that differs between the arms of a study, or an arm given twice, is refused [multinma 89, 92]', () => {
  const bad = ARMS.map((a, i) => (i === 1 ? { ...a, covariate: 51 } : a));
  assert.throws(() => NMR.armsToContrasts(bad, { type: 'binary', sm: 'OR' }), /covariate must be the same in every arm of a study/);
  assert.throws(() => NMR.armsToContrasts([...ARMS, ARMS[0]], { type: 'binary', sm: 'OR' }), /gives treatment A twice/);
  assert.throws(() => NMR.armsToContrasts(ARMS.map((a, i) => (i === 0 ? { ...a, events: Infinity } : a)), { type: 'binary', sm: 'OR' }), /events must be a whole number/);
});
