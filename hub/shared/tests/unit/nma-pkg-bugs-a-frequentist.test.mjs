// Pinning tests, lane A (frequentist network pages): fault classes reported in the 23 Dec 2026 audits of gemtc,
// BUGSnet, bnma, nmaINLA and multinma, run through the Ahmadmeta pages' own code. These classes are NOT shown by the
// pages on the inputs below; the tests keep it that way. (Classes the pages did share have their own fail-first
// tests: nma-pkg-bugs-colon-designs, -lookalike-labels, -engine-label-keys, -direction-option.)
//
//   G01  node-split / multi-arm covariance after a change of baseline            -> relabelling changes nothing
//   B01  pooled estimate depends on row or arm order; B vs A is not -(A vs B)    -> order and direction invariance
//   B02  mean difference pooled wrongly                                          -> closed form
//   B03  "Drug A" matched inside "Drug AB"                                       -> prefix names stay apart
//   I01  log OR with zero events in one arm                                      -> closed form with 0.5 correction
//   I02/I03 design signs for non-reference comparisons, treatment ids with gaps  -> consistency equations hold
//   N02  third arm when every study has three arms                               -> closed form
//   G02/P01 dependence on the outcome's units or origin                          -> scale and shift invariance
//   G03  rank direction                                                          -> the two directions are complements
//   multinma 13, 43-47  names with ":" "[" "]" "_"                               -> distinct, analysed, same numbers
//   multinma 58/89, 88  single-arm or duplicate-arm studies, infinite values     -> refused, naming the row
//   multinma 59  a comparison listed twice in node-splitting                     -> listed once
//
// Expected values are closed forms or the same page on the same data written another way; no page arithmetic is
// re-implemented here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadPage, text } from './helpers/page-vm.mjs';
import { harness } from '../../../../nma-inconsistency/tests/numerics-harness.mjs';

const require = createRequire(import.meta.url);
const MC = require('../../../../shared/ma-comparisons-v1.js');
const BU = require('../../../../bucher/contrast-engine.js');
globalThis.AlmNmaMultiarm = require('../../../../shared/nma-multiarm-v1.js');
globalThis.AlmTail = require('../../../../shared/upper-tail.js');
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
require('../../../../nma/displays-panel.js');
require('../../../../nma/netmetabin-panel.js');
const D = globalThis.AlmNmaDisplays, NB = globalThis.AlmNetBin;

const near = (a, b, tol, what) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const q = x => (typeof x === 'string' && /[,"\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x);
const csv = rows => rows.map(r => r.map(q).join(', ')).join('\n');
// three-arm study with independent arms: contrasts A-B, A-C, B-C from arm variances
const tri = (id, a, b, c, ab, ac, v) => [[id, a, b, ab, Math.sqrt(v[0] + v[1])], [id, a, c, ac, Math.sqrt(v[0] + v[2])], [id, b, c, ac - ab, Math.sqrt(v[1] + v[2])]];

// Name sets every relabelling test runs through. Each maps A, B, C, D to four labels.
const NAMES = {
  'baseline moves (Z, Y, X, W)': ['Z', 'Y', 'X', 'W'],
  'prefixes': ['Drug A', 'Drug AB', 'Drug', 'Drug ABC'],
  'punctuation': ['A:1', 'A[1]', 'A_1', 'A 1'],
  'roman numerals': ['I', 'II', 'III', 'IV'],
  'numbers with gaps': ['1', '10', '2', '4'],
  'TNF / TNFplus': ['TNF', 'TNFplus', 'TNF+', 'aTNF'],
  'commas, quotes, vs': ['a, b', 'a "q"', 'x vs y', 'x'],
  'unicode': ['Caf\u00e9', '\u03b1-blocker', '\u85ac', 'na\u00efve'],
};
const mapOf = labels => Object.fromEntries(['A', 'B', 'C', 'D'].map((t, i) => [t, labels[i]]));

// =============================================================== nma page
// Row: study, t1, t2, est (t2 minus t1), SE. One three-arm and one further three-arm study, heterogeneous.
const NMA = [['s1', 'A', 'B', -0.5, 0.2], ['s2', 'A', 'C', -0.9, 0.25], ['s3', 'B', 'C', 0.4, 0.22], ['s4', 'A', 'B', 0.3, 0.3],
  ['s5', 'C', 'D', 0.3, 0.3], ['s6', 'B', 'D', -0.6, 0.3], ['s7', 'A', 'C', -0.1, 0.2],
  ...tri('m1', 'A', 'B', 'C', -0.4, -0.7, [0.02, 0.03, 0.04]), ...tri('m2', 'B', 'C', 'D', 0.1, -0.5, [0.02, 0.03, 0.04])];
const nmaCtx = loadPage('nma/index.html', {
  shared: ['shared/ma-studies-v1.js', 'shared/ma-comparisons-v1.js', 'shared/nma-multiarm-v1.js'],
  pick: s => s.includes('__almNmaCompute'),
}).ctx;
const nma = (rows, ref, opts) => nmaCtx.__almNmaCompute(csv(rows), ref, opts);
// every pairwise difference and SE of both models, tau2, P-scores, keyed by the ORIGINAL names
function nmaSummary(r, back = t => t, scale = 1) {
  assert.equal(r.error, undefined, r.error);
  const a = r.analysis, out = { tau2: a.tau2 / (scale * scale), Q: a.Q, df: a.df, d: {}, ps: {} };
  a.treatments.forEach((ti, i) => {
    out.ps[back(ti)] = [a.pscore.common[i], a.pscore.random[i]];
    a.treatments.forEach((tj, j) => { out.d[back(ti) + '|' + back(tj)] = [a.common.TE[i][j] / scale, a.common.seTE[i][j] / scale, a.random.TE[i][j] / scale, a.random.seTE[i][j] / scale]; });
  });
  return out;
}
function sameNma(x, y, what, tol = 1e-9) {
  near(y.tau2, x.tau2, tol, what + ' tau2'); near(y.Q, x.Q, 1e-8, what + ' Q'); assert.equal(y.df, x.df);
  for (const k of Object.keys(x.d)) x.d[k].forEach((v, i) => near(y.d[k][i], v, tol, `${what} ${k} [${i}]`));
  for (const k of Object.keys(x.ps)) x.ps[k].forEach((v, i) => near(y.ps[k][i], v, tol, `${what} P-score ${k}`));
}
// DerSimonian-Laird is closed form: invariance holds to rounding (1e-9). REML and ML are found by a numerical search
// whose stopping point moves in about the 8th significant digit with row order, labels and units (seen: 2e-9 to
// 1.3e-8 in tau2 on this network). That is far below anything the page prints (4 decimals), so those estimators are
// pinned at 1e-6; the tolerance documents the search accuracy, it is not a claim of exact invariance.
const TOL = { DL: 1e-9, REML: 1e-6, ML: 1e-6, 'REML-exact': 1e-6 };
for (const tau of ['DL', 'REML', 'ML', 'REML-exact']) {
  const base = nmaSummary(nma(NMA, 'A', { tau })), tol = TOL[tau];
  test(`nma (${tau}): control network has heterogeneity and two multi-arm studies`, () => {
    assert.ok(base.tau2 > 0.01); assert.equal(nma(NMA, 'A', { tau }).analysis.multiArmStudies.length, 2);
  });
  test(`nma (${tau}) B01: row order, arm order within rows, and the reference do not change any estimate`, () => {
    sameNma(base, nmaSummary(nma(NMA.slice().reverse(), 'A', { tau })), 'rows reversed', tol);
    sameNma(base, nmaSummary(nma(NMA.map(r => [r[0], r[2], r[1], -r[3], r[4]]), 'A', { tau })), 'arms swapped', tol);
    sameNma(base, nmaSummary(nma(NMA.map((r, i) => (i % 2 ? [r[0], r[2], r[1], -r[3], r[4]] : r)), 'A', { tau })), 'every second row swapped', tol);
    // netmeta's REML/ML step depends on the reference when a multi-arm study lacks it (documented on the page), so the
    // reference check runs where it must hold exactly: DL and the full-covariance likelihood.
    if (tau === 'DL' || tau === 'REML-exact') for (const ref of ['B', 'C', 'D']) sameNma(base, nmaSummary(nma(NMA, ref, { tau })), 'reference ' + ref, tol);
  });
  test(`nma (${tau}) B01: B versus A is minus A versus B, with the same SE`, () => {
    for (const k of Object.keys(base.d)) { const [a, b] = k.split('|'), r = base.d[b + '|' + a]; near(base.d[k][0], -r[0], 1e-12, k); near(base.d[k][1], r[1], 1e-12, k); near(base.d[k][2], -r[2], 1e-12, k); }
  });
  test(`nma (${tau}) I02/I03: consistency, d(A,C) = d(A,B) + d(B,C) for every triple`, () => {
    const T = ['A', 'B', 'C', 'D'];
    for (const a of T) for (const b of T) for (const c of T) for (const m of [0, 2]) near(base.d[a + '|' + c][m], base.d[a + '|' + b][m] + base.d[b + '|' + c][m], 1e-10, `${a}${b}${c}`);
  });
  for (const [label, names] of Object.entries(NAMES)) {
    // The reference-dependent netmeta REML/ML step also depends on which treatment sorts first; exact invariance is
    // required of DL and of the full-covariance likelihood.
    if (tau !== 'DL' && tau !== 'REML-exact') continue;
    test(`nma (${tau}) G01/B03/names: relabelled as ${label}`, () => {
      const m = mapOf(names), back = t => Object.keys(m).find(k => m[k] === t);
      const r = nma(NMA.map(x => [x[0], m[x[1]], m[x[2]], x[3], x[4]]), m.A, { tau });
      assert.equal(r.treatments.length, 4);
      sameNma(base, nmaSummary(r, back), label, tol);
    });
  }
  test(`nma (${tau}) G02/P01: effects and SEs times 1000 give estimates times 1000, tau2 times 1e6, same P-scores`, () => {
    sameNma(base, nmaSummary(nma(NMA.map(r => [r[0], r[1], r[2], r[3] * 1000, r[4] * 1000]), 'A', { tau }), t => t, 1000), 'x1000', Math.max(tol, 1e-8));
  });
}
test('nma N02: every study has three arms; the third arm is the plain mean (closed form)', () => {
  const v = [0.08, 0.08, 0.08];
  const r = nma([...tri('t1', 'A', 'B', 'C', -0.1, 3, v), ...tri('t2', 'A', 'B', 'C', 0.1, 3.1, v), ...tri('t3', 'A', 'B', 'C', 0, 2.9, v)], 'A');
  near(r.fe.est.C.d, 3, 1e-12, 'C vs A'); near(r.fe.est.B.d, 0, 1e-12, 'B vs A');
  near(r.fe.est.C.se, Math.sqrt(0.16 / 3), 1e-12, 'SE C vs A'); near(r.fe.est.B.se, Math.sqrt(0.16 / 3), 1e-12, 'SE B vs A');
  const one = nma(tri('t1', 'A', 'B', 'C', -0.1, 3, v), 'A');
  near(one.fe.est.C.d, 3, 1e-12, 'one three-arm study'); near(one.fe.est.C.se, 0.4, 1e-12, 'one three-arm study SE');
});
test('nma: one study, one comparison is its own estimate', () => {
  const r = nma([['s1', 'A', 'B', 0.5, 0.2]], 'A');
  near(r.fe.est.B.d, 0.5, 1e-12, 'd'); near(r.fe.est.B.se, 0.2, 1e-12, 'se'); near(r.re.est.B.se, 0.2, 1e-12, 'RE se');
});
test('nma multinma 58/88/89: bad rows are refused by row, never dropped', () => {
  const ok = NMA.slice(0, 4);
  const refused = (extra, re) => { const r = nma([...ok, extra], 'A'); assert.match(r.error || '', re, JSON.stringify(extra)); };
  refused(['s9', 'A', 'B', 'Infinity', 0.2], /Row 5 .*estimate must be a finite number/);
  refused(['s9', 'A', 'B', '1e400', 0.2], /Row 5 .*estimate/);
  refused(['s9', 'A', 'B', 0.1, '1e400'], /Row 5 .*SE/);
  refused(['s9', 'A', 'B', 0.1, 0], /Row 5 .*SE must be greater than 0/);
  refused(['s9', 'A', 'B', 0.1, -0.2], /Row 5 .*SE must be greater than 0/);
  refused(['s9', 'A', 'B', '0.1x', 0.2], /Row 5 .*estimate/);
  refused(['s9', 'A', 'A', 0.1, 0.2], /Row 5 .*treatment2 must differ/);
  refused(['s1', 'A', 'B', -0.5, 0.2], /duplicated comparison/);
  refused(['s1', 'A', 'C', -0.5, 0.2], /incomplete set of comparisons/);
  assert.match(nma([['s1', 'A', 'B', 0.5, 0.2], ['s2', 'C', 'D', 0.5, 0.2]], 'A').error || 'not refused', /insufficient contrasts|disconnected/i);
});
test('nma: a tiny but valid SE is analysed, not refused (multinma 93)', () => {
  const r = nma(NMA.map(x => [x[0], x[1], x[2], x[3] * 1e-9, x[4] * 1e-9]), 'A');
  assert.equal(r.error, undefined);
  sameNma(nmaSummary(nma(NMA, 'A')), nmaSummary(r, t => t, 1e-9), 'x1e-9', 1e-7);
});

// =============================================================== ranking (displays panel)
test('ranks G03: probabilities sum to 1 by treatment and by rank; the two directions mirror each other', () => {
  const rows = NMA.map(r => ({ study: r[0], t1: r[1], t2: r[2], est: r[3], se: r[4] }));
  for (const model of ['common', 'random']) for (const rankMode of ['netmeta', 'mvn']) {
    const d = D.analyse(rows, { model, rankMode, smallValues: 'desirable' }), u = D.analyse(rows, { model, rankMode, smallValues: 'undesirable' });
    const P = d.rank.rows.map(r => r.prob), U = u.rank.rows.map(r => r.prob), n = P.length;
    P.forEach((p, i) => near(p.reduce((a, b) => a + b, 0), 1, 1e-9, `${model} ${rankMode} row ${i}`));
    for (let j = 0; j < n; j++) near(P.reduce((a, p) => a + p[j], 0), 1, 1e-9, `${model} ${rankMode} rank ${j + 1}`);
    d.pscore.forEach((p, i) => near(p + u.pscore[i], 1, 1e-12, 'P-score complement'));
    // rank r when small is good = rank n + 1 - r when large is good (exactly for the exact mode, to simulation error otherwise)
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) near(P[i][j], U[i][n - 1 - j], rankMode === 'netmeta' ? 1e-9 : 0.01, `${model} ${rankMode} mirror ${i},${j}`);
    d.rank.rows.forEach((r, i) => near(r.sucra + u.rank.rows[i].sucra, 1, rankMode === 'netmeta' ? 1e-9 : 0.01, 'SUCRA complement'));
  }
});
test('ranks: exact rank probabilities do not depend on labels or row order', () => {
  const rowsOf = (list, m) => list.map(r => ({ study: r[0], t1: m[r[1]], t2: m[r[2]], est: r[3], se: r[4] }));
  const id = mapOf(['A', 'B', 'C', 'D']), base = D.analyse(rowsOf(NMA, id), { model: 'random' });
  for (const [label, names] of Object.entries(NAMES)) {
    const m = mapOf(names), o = D.analyse(rowsOf(NMA.slice().reverse(), m), { model: 'random' });
    base.trts.forEach((t, i) => { const k = o.trts.indexOf(m[t]); base.rank.rows[i].prob.forEach((p, j) => near(o.rank.rows[k].prob[j], p, 1e-9, `${label} ${t} rank ${j + 1}`)); });
  }
});

// =============================================================== arm data -> contrasts (extraction bus converter)
const arms = (id, list) => ({ id, arms: list.map(a => (a.length === 3 ? { treatment: a[0], events: a[1], n: a[2] } : { treatment: a[0], mean: a[1], sd: a[2], n: a[3] })) });
const conv = (studies, sm) => MC.toContrastsDetailed(MC.buildEnvelope(studies, sm), { convention: 'pairwise' });
test('converter I01: log OR with no events in one arm uses 0.5 in every cell of that study (closed form)', () => {
  const r = conv([arms('s1', [['T', 10, 100], ['C', 0, 50]])], 'OR').rows[0];
  near(r.te, Math.log((10.5 / 90.5) / (0.5 / 50.5)), 1e-12, 'log OR'); near(r.se, Math.sqrt(1 / 10.5 + 1 / 90.5 + 1 / 0.5 + 1 / 50.5), 1e-12, 'SE');
  const full = conv([arms('s1', [['T', 100, 100], ['C', 40, 50]])], 'OR').rows[0];
  near(full.te, Math.log((100.5 / 0.5) / (40.5 / 10.5)), 1e-12, 'log OR, every participant with the event in one arm');
  const none = conv([arms('s1', [['T', 10, 100], ['C', 5, 50]])], 'OR').rows[0];
  near(none.te, Math.log((10 / 90) / (5 / 45)), 1e-12, 'no correction without a zero cell');
});
test('converter B01: arm order only changes the sign; a study with no events at all is left out and named', () => {
  const a = conv([arms('s1', [['A', 10, 100], ['B', 20, 100]])], 'OR').rows[0], b = conv([arms('s1', [['B', 20, 100], ['A', 10, 100]])], 'OR').rows[0];
  assert.equal(a.treatment1, 'A'); assert.equal(b.treatment1, 'B'); near(a.te, -b.te, 1e-15, 'sign'); near(a.se, b.se, 1e-15, 'SE');
  const dz = conv([arms('s1', [['A', 0, 100], ['B', 0, 100]]), arms('s2', [['A', 3, 100], ['B', 5, 100]])], 'OR');
  assert.equal(dz.rows.length, 1); assert.equal(dz.excluded.length, 1); assert.equal(dz.excluded[0].study, 's1');
});
test('converter B02/P01/G02: mean difference in closed form, unchanged by a shift; SMD unchanged by units', () => {
  const s = [arms('s1', [['A', 1, 1, 50], ['B', 3, 2, 40]])];
  const md = conv(s, 'MD').rows[0];
  near(md.te, -2, 1e-12, 'MD'); near(md.se, Math.sqrt(1 / 50 + 4 / 40), 1e-12, 'SE MD');
  const shifted = conv([arms('s1', [['A', 1 * 1000 + 5000, 1000, 50], ['B', 3 * 1000 + 5000, 2000, 40]])], 'MD').rows[0];
  near(shifted.te, -2000, 1e-9, 'MD after x1000 + 5000'); near(shifted.se, 1000 * md.se, 1e-9, 'SE after x1000 + 5000');
  const g = conv(s, 'SMD').rows[0], g2 = conv([arms('s1', [['A', 1 * 1000 + 5000, 1000, 50], ['B', 3 * 1000 + 5000, 2000, 40]])], 'SMD').rows[0];
  near(g2.te, g.te, 1e-12, 'SMD does not depend on units'); near(g2.se, g.se, 1e-12, 'SE of SMD does not depend on units');
  assert.ok(g.te < 0 && Math.abs(g.te) < 2 / 1.5);
});

// =============================================================== netmetabin panel
test('netmetabin B01/B03/names: row order and labels do not change the Mantel-Haenszel or NCH estimates', () => {
  const A = [['s1', 'A', 10, 100], ['s1', 'B', 20, 100], ['s2', 'A', 12, 100], ['s2', 'C', 22, 100], ['s3', 'B', 11, 100], ['s3', 'C', 21, 100],
    ['s4', 'A', 9, 100], ['s4', 'B', 19, 100], ['s4', 'C', 25, 100], ['s5', 'C', 9, 80], ['s5', 'D', 4, 80], ['s6', 'A', 0, 60], ['s6', 'D', 3, 60]];
  const fit = (list, method) => { const p = NB.parse(list.map(a => a.join(';')).join('\n')); assert.deepEqual(p.errors, []); const r = NB.fit(p.arms, { method }); assert.equal(r.ok, true, r.reason); return r; };
  for (const method of ['MH', 'NCH']) {
    const base = fit(A, method);
    for (const [label, names] of Object.entries(NAMES)) {
      if (names.some(n => /[;:]/.test(n))) continue; // ";" is this panel's field separator; ":" in names has its own test
      const m = mapOf(names), o = fit(A.slice().reverse().map(a => [a[0], m[a[1]], a[2], a[3]]), method);
      base.trts.forEach((ti, i) => base.trts.forEach((tj, j) => {
        const i2 = o.trts.indexOf(m[ti]), j2 = o.trts.indexOf(m[tj]);
        near(o.TE[i2][j2], base.TE[i][j], 1e-9, `${method} ${label} ${ti} v ${tj}`); near(o.seTE[i2][j2], base.seTE[i][j], 1e-9, `${method} ${label} SE ${ti} v ${tj}`);
      }));
    }
    base.trts.forEach((_, i) => base.trts.forEach((_2, j) => near(base.TE[i][j], -base.TE[j][i], 1e-12, 'antisymmetric')));
  }
});
test('netmetabin multinma 58/89: a one-arm study and a repeated arm are refused by line', () => {
  assert.match(NB.parse('s1,A,3,100\ns2,A,5,100\ns2,B,12,100').errors.join(' '), /Study s1 has one arm only/);
  assert.match(NB.parse('s1,A,3,100\ns1,A,5,100\ns1,B,12,100').errors.join(' '), /Line 2: study s1 already has an arm for A/);
  assert.match(NB.parse('s1,A,3,Infinity\ns1,B,5,100').errors.join(' '), /Line 1/);
});

// =============================================================== nma-inconsistency page (node-splitting)
// Row: A, B, effect (A minus B), SE, study.
const tri2 = (id, a, b, c, ab, ac, v) => tri(id, a, b, c, ab, ac, v).map(r => [r[1], r[2], r[3], r[4], r[0]]);
const INCO = [['A', 'B', 0.5, 0.2, 's1'], ['A', 'C', 0.9, 0.25, 's2'], ['B', 'C', -0.4, 0.22, 's3'], ['A', 'B', -0.3, 0.3, 's4'], ['A', 'C', 0.1, 0.2, 's5'],
  ['B', 'C', 0.5, 0.2, 's6'], ['C', 'D', 0.3, 0.3, 's7'], ['B', 'D', 0.6, 0.3, 's8'], ...tri2('m1', 'A', 'B', 'C', 0.4, 0.7, [0.02, 0.03, 0.04]), ...tri2('m2', 'B', 'C', 'D', 0.1, 0.5, [0.02, 0.03, 0.04])];
function inco(rows, model) {
  const { c, elements } = harness();
  elements.get('f-model').value = model;
  c.__almIncoLoad(rows.map(r => r.map(q).join(',')).join('\n'));
  const r = c._almLastInco();
  assert.notEqual(r.status, 'refused', r.reason);
  return r;
}
// node-splits keyed by the unordered pair of ORIGINAL names, oriented first-minus-second in sorted original names
function incoSummary(r, back = t => t, scale = 1) {
  const est = {}; for (const [t, v] of Object.entries(r.estimatesRandom)) est[back(t)] = v.est / scale;
  const T = Object.keys(est).sort(), d = {};
  for (const a of T) for (const b of T) d[a + '|' + b] = est[a] - est[b];
  return { d, tau2: r.tau2 / (scale * scale), dbt: r.dbt, n: r.nodeSplit.length,
    p: r.nodeSplit.map(s => s.p).sort((x, y) => x - y), absDiff: r.nodeSplit.map(s => Math.abs(s.diff) / scale).sort((x, y) => x - y), seDiff: r.nodeSplit.map(s => s.seDiff / scale).sort((x, y) => x - y) };
}
function sameInco(x, y, what) {
  near(y.tau2, x.tau2, 1e-8, what + ' tau2'); near(y.dbt.Q, x.dbt.Q, 1e-7, what + ' global Q'); assert.equal(y.dbt.df, x.dbt.df); assert.equal(y.n, x.n, what + ' number of node-splits');
  for (const k of Object.keys(x.d)) near(y.d[k], x.d[k], 1e-8, `${what} ${k}`);
  x.p.forEach((v, i) => near(y.p[i], v, 1e-7, `${what} node-split p ${i}`));
  x.absDiff.forEach((v, i) => near(y.absDiff[i], v, 1e-7, `${what} direct minus indirect ${i}`));
  x.seDiff.forEach((v, i) => near(y.seDiff[i], v, 1e-7, `${what} SE of the difference ${i}`));
}
for (const model of ['FE', 'DL', 'PM', 'REML', 'ML']) {
  const base = incoSummary(inco(INCO, model));
  test(`nma-inconsistency (${model}) G01/B01: row order, arm order, labels and units do not change node-splits or the global test`, () => {
    if (model !== 'FE') assert.ok(base.tau2 > 0.01);
    sameInco(base, incoSummary(inco(INCO.slice().reverse(), model)), 'rows reversed');
    sameInco(base, incoSummary(inco(INCO.map((r, i) => (i % 2 ? [r[1], r[0], -r[2], r[3], r[4]] : r)), model)), 'every second row swapped');
    for (const [label, names] of Object.entries(NAMES)) {
      const m = mapOf(names), back = t => Object.keys(m).find(k => m[k] === t);
      sameInco(base, incoSummary(inco(INCO.map(r => [m[r[0]], m[r[1]], r[2], r[3], r[4]]), model), back), label);
    }
    sameInco(base, incoSummary(inco(INCO.map(r => [r[0], r[1], r[2] * 1000, r[3] * 1000, r[4]]), model), t => t, 1000), 'x1000');
    sameInco(base, incoSummary(inco(INCO.map(r => [r[0], r[1], r[2], r[3], r[4] + ':[x]_' ]), model)), 'study IDs with punctuation');
  });
  test(`nma-inconsistency (${model}) multinma 59: each comparison is split once`, () => {
    const r = inco(INCO.map((x, i) => (i % 2 ? [x[1], x[0], -x[2], x[3], x[4]] : x)), model), seen = r.nodeSplit.map(s => s.comparison);
    assert.equal(new Set(seen).size, seen.length); assert.equal(seen.length, 5);
  });
}
test('nma-inconsistency N02: every study has three arms; closed-form estimates, nothing to split', () => {
  const v = [0.08, 0.08, 0.08];
  const r = inco([...tri2('t1', 'A', 'B', 'C', 0.1, -3, v), ...tri2('t2', 'A', 'B', 'C', -0.1, -3.1, v), ...tri2('t3', 'A', 'B', 'C', 0, -2.9, v)], 'FE');
  near(r.estimates.C.est, 3, 1e-10, 'C relative to A'); near(r.estimates.B.est, 0, 1e-10, 'B relative to A'); near(r.estimates.C.se, Math.sqrt(0.16 / 3), 1e-10, 'SE');
  assert.equal(r.nodeSplit.length, 0); assert.equal(r.dbt.df, 0);
});

// =============================================================== nma-global-inconsistency page
test('nma-global-inconsistency B01/names: order, direction, labels and units do not change the test; bad rows are refused by line', () => {
  const G = [['A', 'B', 0.5, 0.2], ['A', 'C', 0.9, 0.25], ['B', 'C', 0.2, 0.22], ['A', 'B', 0.3, 0.3], ['C', 'D', 0.3, 0.3], ['B', 'D', 0.9, 0.3], ['A', 'D', 0.2, 0.3]];
  const run = rows => { const p = loadPage('nma-global-inconsistency/index.html', { pick: s => s.includes('function pchi(') }); p.ctx.__almNgiLoad(rows.map(r => r.map(q).join(',')).join('\n')); return { r: p.ctx._almLastNgi(), msg: text(p.el('lr-result').innerHTML) }; };
  const base = run(G).r;
  assert.ok(base && base.dDf === 3 && base.dQ > 1);
  const same = (rows, what) => { const r = run(rows).r; assert.ok(r, what + ' refused'); near(r.dQ, base.dQ, 1e-8, what + ' Q'); assert.equal(r.dDf, base.dDf); near(r.p, base.p, 1e-9, what + ' p'); near(r.cons.tau2, base.cons.tau2, 1e-9, what + ' tau2'); };
  same(G.slice().reverse(), 'rows reversed');
  same(G.map(r => [r[1], r[0], -r[2], r[3]]), 'arms swapped');
  for (const [label, names] of Object.entries(NAMES)) { const m = mapOf(names); same(G.map(r => [m[r[0]], m[r[1]], r[2], r[3]]), label); }
  same(G.map(r => [({ A: 'A', B: 'BC', C: 'AB', D: 'C' })[r[0]], ({ A: 'A', B: 'BC', C: 'AB', D: 'C' })[r[1]], r[2], r[3]]), 'names whose concatenations collide (A+BC, AB+C)');
  const scaled = run(G.map(r => [r[0], r[1], r[2] * 1000, r[3] * 1000])).r; near(scaled.dQ, base.dQ, 1e-8, 'x1000 Q'); near(scaled.cons.tau2 / 1e6, base.cons.tau2, 1e-9, 'x1000 tau2');
  for (const [bad, re] of [[['A', 'B', 'Infinity', 0.2], /Line 8: the effect is not a number/], [['A', 'B', 0.1, 0], /Line 8: the SE must be a number above 0/], [['A', 'B', 0.1, '1e400'], /Line 8: the SE/], [['A', 'A', 0.1, 0.2], /Line 8: the two treatments are the same/]]) {
    const x = run([...G, bad]); assert.equal(x.r, null); assert.match(x.msg, re);
  }
});

// =============================================================== bucher page engine
test('bucher B01/names: B versus A is minus A versus B; order, labels and units do not matter; dependent rows are refused', () => {
  const rows = [['s1', 'A', 'C', -0.5, 0.2], ['s2', 'C', 'A', 0.3, 0.25], ['s3', 'B', 'C', -0.2, 0.2], ['s4', 'B', 'C', -0.1, 0.3]];
  const rec = (list, m = t => t, k = 1) => list.map(r => ({ study: r[0], treat1: m(r[1]), treat2: m(r[2]), TE: r[3] * k, seTE: r[4] * k }));
  const ab = BU.compute(rec(rows), { A: 'A', B: 'B', C: 'C' }), ba = BU.compute(rec(rows), { A: 'B', B: 'A', C: 'C' });
  // closed form: inverse-variance pools of A v C and B v C, then their difference
  const w = (v) => 1 / (v * v), ac = (-0.5 * w(0.2) + -0.3 * w(0.25)) / (w(0.2) + w(0.25)), bc = (-0.2 * w(0.2) + -0.1 * w(0.3)) / (w(0.2) + w(0.3));
  near(ab.indirect.mu, ac - bc, 1e-12, 'indirect A v B'); near(ab.indirect.se, Math.sqrt(1 / (w(0.2) + w(0.25)) + 1 / (w(0.2) + w(0.3))), 1e-12, 'SE');
  near(ba.indirect.mu, -ab.indirect.mu, 1e-15, 'B v A'); near(ba.indirect.se, ab.indirect.se, 1e-15, 'SE B v A');
  near(BU.compute(rec(rows.slice().reverse()), { A: 'A', B: 'B', C: 'C' }).indirect.mu, ab.indirect.mu, 1e-15, 'rows reversed');
  for (const [label, names] of Object.entries(NAMES)) { const m = mapOf(names), r = BU.compute(rec(rows, t => m[t]), { A: m.A, B: m.B, C: m.C }); near(r.indirect.mu, ab.indirect.mu, 1e-15, label); near(r.indirect.se, ab.indirect.se, 1e-15, label); }
  near(BU.compute(rec(rows, t => t, 1000), { A: 'A', B: 'B', C: 'C' }).indirect.mu, 1000 * ab.indirect.mu, 1e-9, 'x1000');
  const bad = extra => assert.throws(() => BU.compute([...rec(rows), extra], { A: 'A', B: 'B', C: 'C' }), RangeError);
  bad({ study: 's5', treat1: 'A', treat2: 'C', TE: Infinity, seTE: 0.2 }); bad({ study: 's5', treat1: 'A', treat2: 'C', TE: '0.1x', seTE: '0.2' });
  bad({ study: 's5', treat1: 'A', treat2: 'C', TE: 0.1, seTE: 0 }); bad({ study: 's1', treat1: 'B', treat2: 'C', TE: 0.1, seTE: 0.2 }); bad({ study: 's5', treat1: 'A', treat2: 'A', TE: 0.1, seTE: 0.2 });
  bad({ study: 's5', treat1: 'A', treat2: 'D', TE: 0.1, seTE: 0.2 });
});

// =============================================================== multiplicative-nma page
test('multiplicative-nma B01/names: order, direction, labels, reference and units; unreadable lines are named', () => {
  const M = [['A', 'B', 0.5, 0.2], ['A', 'C', 0.8, 0.25], ['B', 'C', 0.4, 0.3], ['A', 'B', 0.65, 0.28], ['A', 'C', 0.7, 0.22], ['C', 'D', -0.2, 0.3], ['B', 'D', 0.4, 0.25]];
  const E = require('../../../../shared/multiplicative-nma.js');
  const fit = (rows, trts) => { const r = E.fit(rows.map(x => ({ trtA: x[0], trtB: x[1], yi: x[2], sei: x[3] })), trts); assert.equal(r.ok, true, r.error); return r; };
  const base = fit(M, ['A', 'B', 'C', 'D']);
  const same = (r, m, k, what) => { near(r.phi, base.phi, 1e-9, what + ' phi'); near(r.Q, base.Q, 1e-8, what + ' Q'); near(r.additive.tau2 / (k * k), base.additive.tau2, 1e-8, what + ' tau2');
    for (const t of ['B', 'C', 'D']) { near(r.effects[m(t)].estimate / k, base.effects[t].estimate, 1e-9, `${what} ${t}`); near(r.effects[m(t)].se / k, base.effects[t].se, 1e-9, `${what} SE ${t}`); } };
  same(fit(M.slice().reverse(), ['A', 'B', 'C', 'D']), t => t, 1, 'rows reversed');
  same(fit(M.map(r => [r[1], r[0], -r[2], r[3]]), ['A', 'B', 'C', 'D']), t => t, 1, 'arms swapped');
  same(fit(M.map(r => [r[0], r[1], r[2] * 1000, r[3] * 1000]), ['A', 'B', 'C', 'D']), t => t, 1000, 'x1000');
  for (const [label, names] of Object.entries(NAMES)) { const m = mapOf(names); same(fit(M.map(r => [m[r[0]], m[r[1]], r[2], r[3]]), names), t => m[t], 1, label); }
  const refB = fit(M, ['B', 'A', 'C', 'D']);
  near(refB.effects.A.estimate, -base.effects.B.estimate, 1e-10, 'reference B: A is minus B'); near(refB.effects.C.estimate, base.effects.C.estimate - base.effects.B.estimate, 1e-10, 'reference B: C');
  // the page names each line it cannot read
  const p = loadPage('multiplicative-nma/index.html', { shared: ['shared/ma-core.js', 'shared/multiplicative-nma.js', 'multiplicative-nma/multiarm.js'], pick: s => s.includes('function syncReferenceOptions') });
  p.el('data').value = M.map(r => r.join(', ')).join('\n') + '\nA, D, oops, 0.2\nA, D, 0.1, 0\nA, D, Infinity, 0.2';
  p.fire('btn-run');
  assert.match(p.el('leftout').textContent, /Left out .*line 8, line 9, line 10; 7 rows fitted/);
});
