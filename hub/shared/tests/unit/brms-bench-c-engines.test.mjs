// Lane C of the check of allmeta pages against classes of fault reported in an audit of the R package brms
// (register rows are cited by their cause id, C0xx). These are pins: on the inputs below the engines do not show
// the fault, and the tests keep it that way. No page code is changed by this file.
//   C004  results computed on a reordered copy of the rows and paired with values in the original order
//   C018  group keys pasted from labels with a separator, so distinct groups merge ("a_b"+"c" = "a"+"b_c")
//   C016  arrays of different shape bound together (studies that report different subsets of outcomes)
//   C019  several terms that all receive the values of the last one
//   C021  a correlation / covariance matrix that is not positive definite accepted without a message
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const R = (p) => require(path.join(root, p));
const NMA = R('shared/nma-multiarm-v1.js');
const NMR = R('shared/nma-meta-regression.js');
const MON = R('shared/multi-outcome-nma.js');
const MOM = R('shared/multi-outcome-ma.js');
const MVO = R('shared/multivariate-outcomes.js');
const MV = R('shared/multivariate-ma.js');
const CR = R('shared/crossed-ma.js');
const ML = R('shared/multilevel-reml.js');
const SEQ = R('shared/sequential-ma.js');
globalThis.AlmBnmaEngine = R('bayesian-nma/mcmc-engine.js');
const PANEL = R('bayesian-nma/mcmc-panel.js');

function shuffle(a, seed) { a = a.slice(); let s = seed; for (let i = a.length - 1; i > 0; i--) { s = (s * 1103515245 + 12345) % 2147483648; const j = s % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg}: ${a} vs ${b}`);

// ---- contrast-level network meta-analysis (nma, bayesian-nma quick panel) ----
// one three-arm study (s4); P, Q, R, S are replaced by the labels under test
function net(P, Q, Rr, S) {
  return [
    { study: 's1', t1: P, t2: Q, est: 0.5, se: 0.2 }, { study: 's2', t1: P, t2: Rr, est: 0.8, se: 0.25 }, { study: 's3', t1: Q, t2: Rr, est: 0.2, se: 0.3 },
    { study: 's4', t1: P, t2: Q, est: 0.4, se: 0.22 }, { study: 's4', t1: P, t2: S, est: 0.9, se: 0.24 }, { study: 's4', t1: Q, t2: S, est: 0.5, se: 0.23 },
    { study: 's5', t1: Rr, t2: S, est: 0.15, se: 0.2 }, { study: 's6', t1: P, t2: S, est: 1.1, se: 0.3 }];
}
function effects(rows, ref, method) {
  const f = NMA.fit(rows, { ref, model: 're', method: method || 'DL' });
  assert.equal(f.ok, true, f.error);
  const o = {}; f.nonref.forEach((t, i) => { o[t] = [f.d[i], Math.sqrt(f.cov[i][i])]; }); o['tau2'] = [f.tau2, 0];
  return o;
}
const PLAIN = ['P', 'Q', 'R', 'S'];

test('C004 nma engine: row order and the direction a contrast is written in do not change any estimate', () => {
  for (const method of ['DL', 'REML']) {
    const base = effects(net(...PLAIN), 'P', method);
    near(base.Q[0], 0.4857236, 1e-6, 'known value');
    for (let s = 1; s <= 8; s++) {
      const b = effects(shuffle(net(...PLAIN), s), 'P', method);
      for (const k of Object.keys(base)) { near(b[k][0], base[k][0], 1e-10, `${method} shuffle ${s} ${k}`); near(b[k][1], base[k][1], 1e-10, `${method} shuffle ${s} se ${k}`); }
    }
    const flipped = net(...PLAIN).map((r, i) => (i % 2 ? { study: r.study, t1: r.t2, t2: r.t1, est: -r.est, se: r.se } : r));
    const c = effects(flipped, 'P', method);
    for (const k of Object.keys(base)) { near(c[k][0], base[k][0], 1e-10, `${method} flipped ${k}`); near(c[k][1], base[k][1], 1e-10, `${method} flipped se ${k}`); }
  }
});

test('C018 nma engine: labels that would merge when pasted with a separator stay four treatments with the same numbers', () => {
  const base = effects(net(...PLAIN), 'P');
  const sets = {
    underscore: ['a', 'a_b', 'b_c', 'c'], pipe: ['A', 'A|B', 'B|C', 'C'], vs: ['A', 'A vs B', 'B vs C', 'C'], colon: ['a', 'a:b', 'b:c', 'c'],
    comma: ['a', 'a,b', 'b,c', 'c'], dash: ['a', 'a-b', 'b-c', 'c'], dot: ['a', 'a.b', 'b.c', 'c'], numbers: ['1', '01', '1.0', '10'],
    letterCase: ['a', 'A', 'b', 'B'], trailingSpace: ['A', 'A ', 'B', 'B  '],
  };
  for (const [name, L] of Object.entries(sets)) {
    const e = effects(net(...L), L[0]);
    assert.equal(Object.keys(e).length, 4, `${name}: three effects and tau2`);
    PLAIN.slice(1).forEach((p, i) => { near(e[L[i + 1]][0], base[p][0], 1e-10, `${name} ${L[i + 1]}`); near(e[L[i + 1]][1], base[p][1], 1e-10, `${name} se ${L[i + 1]}`); });
  }
});

test('C018 nma engine: study names 1, 01 and 1.0 are three studies', () => {
  const ids = { s1: 1, s2: '01', s3: '1.0', s4: 's 4', s5: 'S5', s6: 's5' };
  const e = effects(net(...PLAIN).map((r) => ({ ...r, study: ids[r.study] })), 'P'), base = effects(net(...PLAIN), 'P');
  for (const k of Object.keys(base)) near(e[k][0], base[k][0], 1e-12, k);
});

test('C018 nma-meta-reg: two labels that become one after its space-to-underscore rule are refused, not merged', () => {
  const rows = [
    { studyId: 's1', trtA: 'P', trtB: 'a b', yi: 0.5, sei: 0.2, covariate: 1 }, { studyId: 's2', trtA: 'P', trtB: 'a_b', yi: 0.8, sei: 0.25, covariate: 2 },
    { studyId: 's3', trtA: 'a b', trtB: 'a_b', yi: 0.2, sei: 0.3, covariate: 3 }, { studyId: 's4', trtA: 'P', trtB: 'a b', yi: 0.4, sei: 0.2, covariate: 4 },
    { studyId: 's5', trtA: 'P', trtB: 'a_b', yi: 0.7, sei: 0.2, covariate: 5 }, { studyId: 's6', trtA: 'P', trtB: 'a b', yi: 0.6, sei: 0.2, covariate: 2.5 }];
  assert.throws(() => NMR.fit(rows, ['P', 'a b', 'a_b'], {}), /Number of treatments changes after replacing whitespaces/);
});

// ---- bayesian-nma MCMC panel ----
const ARMS = ['s1, A, 1.0, 0.2', 's1, B, 1.5, 0.2', 's2, A, 0.9, 0.25', 's2, C, 1.8, 0.25', 's3, B, 1.4, 0.2', 's3, C, 1.7, 0.2',
  's4, A, 1.1, 0.3', 's4, B, 1.6, 0.3', 's4, D, 2.4, 0.3', 's5, C, 1.9, 0.2', 's5, D, 2.2, 0.2'];
function mcmc(lines, rename, opt) {
  const txt = lines.map((l) => l.replace(/, ([ABCD]),/, (m, t) => ', ' + (rename ? rename[t] : t) + ',')).join('\n');
  return PANEL.analyse(txt, 'normal', Object.assign({ linearModel: 'fixed', nChain: 2, nAdapt: 500, nIter: 4000, seed: 1 }, opt || {}));
}

test('C018 bayesian-nma MCMC: labels holding _ | . or " vs " give the same draws as plain labels in the same order', () => {
  const base = mcmc(ARMS);
  assert.equal(base.vsRef.length, 3);
  const sets = { underscore: { A: 'a', B: 'a_b', C: 'b_c', D: 'c' }, pipe: { A: 'a', B: 'a|b', C: 'b|c', D: 'c' }, dot: { A: 'a', B: 'a.b', C: 'b.c', D: 'c' }, vs: { A: 'a', B: 'a vs b', C: 'b vs c', D: 'c' } };
  for (const [name, ren] of Object.entries(sets)) {
    const r = mcmc(ARMS, ren);
    assert.deepEqual(r.treatments, ['A', 'B', 'C', 'D'].map((t) => ren[t]), name);
    r.vsRef.forEach((c, i) => { assert.equal(c.t2, ren[base.vsRef[i].t2], name); assert.equal(c.mean, base.vsRef[i].mean, `${name} ${c.t2}`); assert.equal(c.q975, base.vsRef[i].q975, `${name} ${c.t2}`); });
    r.ranking.forEach((x, i) => assert.equal(x.sucra, base.ranking[i].sucra, `${name} SUCRA`));
    assert.equal(r.dic.DIC, base.dic.DIC, name);
  }
});

test('C004 bayesian-nma MCMC: shuffled arm lines give each treatment the same effect and rank within Monte Carlo error', () => {
  const base = mcmc(ARMS);
  for (let s = 1; s <= 3; s++) {
    const r = mcmc(shuffle(ARMS, s));
    assert.deepEqual(r.treatments, base.treatments);
    r.vsRef.forEach((c, i) => { assert.equal(c.t2, base.vsRef[i].t2); assert.ok(Math.abs(c.mean - base.vsRef[i].mean) < 0.04, `shuffle ${s} ${c.t2}: ${c.mean} vs ${base.vsRef[i].mean}`); });
    r.ranking.forEach((x, i) => assert.ok(Math.abs(x.sucra - base.ranking[i].sucra) < 0.03, `shuffle ${s} SUCRA ${x.treatment}`));
    assert.equal(r.dic.dataPoints, 11);
  }
});

test('C013 bayesian-nma MCMC: effects, ranks and model fit are summarised from the same kept draws when thinning is on', () => {
  const r = mcmc(ARMS, null, { thin: 4, nIter: 4000 });
  assert.equal(r.run.kept, 2 * 1000);
  // rank probabilities are fractions of exactly the kept draws
  r.ranking.forEach((x) => x.probs.forEach((p) => near(p * r.run.kept, Math.round(p * r.run.kept), 1e-9, 'rank probability is a count of kept draws')));
  // P(best) of D equals the share of kept draws in which d.A.D is the largest effect: with these data D is best in nearly all
  const D = r.ranking.find((x) => x.treatment === 'D');
  assert.ok(D.pBest > 0.9 && D.sucra > 0.95);
});

// ---- several outcomes ----
function mon(studies) { const f = MON.fit(studies, ['A', 'B', 'C'], { K: 2 }); assert.equal(f.ok, true, f.error); return f; }
const MON_STUDIES = [
  { id: 's1', contrasts: [{ trtA: 'A', trtB: 'B', outcomes: [{ yi: 0.5, sei: 0.2 }, { yi: 0.3, sei: 0.25 }] }] },
  { id: 's2', contrasts: [{ trtA: 'A', trtB: 'C', outcomes: [{ yi: 0.8, sei: 0.25 }, { yi: 0.5, sei: 0.2 }] }] },
  { id: 's3', contrasts: [{ trtA: 'B', trtB: 'C', outcomes: [{ yi: 0.2, sei: 0.3 }, { yi: NaN, sei: NaN }] }] },
  { id: 's4', contrasts: [{ trtA: 'A', trtB: 'B', outcomes: [{ yi: 0.4, sei: 0.22 }, { yi: 0.2, sei: 0.2 }] }, { trtA: 'A', trtB: 'C', outcomes: [{ yi: 0.9, sei: 0.24 }, { yi: 0.6, sei: 0.2 }] }] },
  { id: 's5', contrasts: [{ trtA: 'A', trtB: 'B', outcomes: [{ yi: 0.7, sei: 0.2 }, { yi: 0.1, sei: 0.3 }] }] },
  { id: 's6', contrasts: [{ trtA: 'A', trtB: 'C', outcomes: [{ yi: 0.6, sei: 0.2 }, { yi: 0.7, sei: 0.3 }] }] }];

test('C004/C016 multi-outcome-nma: study order, contrast order and contrast direction leave both outcomes unchanged (one outcome missing in one study)', () => {
  const base = mon(MON_STUDIES);
  near(base.effects[0].B.estimate, 0.541818, 1e-5, 'known value');
  const same = (f, what) => [0, 1].forEach((k) => ['B', 'C'].forEach((t) => { near(f.effects[k][t].estimate, base.effects[k][t].estimate, 1e-9, `${what} outcome ${k + 1} ${t}`); near(f.effects[k][t].se, base.effects[k][t].se, 1e-9, `${what} se`); }));
  for (let s = 1; s <= 4; s++) same(mon(shuffle(MON_STUDIES, s).map((x) => ({ id: x.id, contrasts: shuffle(x.contrasts, s) }))), 'shuffle ' + s);
  same(mon(MON_STUDIES.map((x) => ({ id: x.id, contrasts: x.contrasts.map((c) => ({ trtA: c.trtB, trtB: c.trtA, outcomes: c.outcomes.map((o) => ({ yi: -o.yi, sei: o.sei })) })) }))), 'flipped');
});

// label, then (effect, SE) for three outcomes; three studies each miss one outcome
const OUT = [['a', 0.1, 0.2, 0.25, 0.21, 0.9, 0.3], ['b', 0.3, 0.25, NaN, NaN, 1.2, 0.35], ['c', NaN, NaN, 0.45, 0.2, 0.7, 0.3], ['d', 0.5, 0.22, 0.6, 0.25, NaN, NaN],
  ['e', 0.0, 0.3, 0.15, 0.2, 1.0, 0.25], ['f', 0.4, 0.2, 0.5, 0.22, 1.4, 0.3], ['g', 0.2, 0.21, 0.3, 0.2, 0.8, 0.33]];
function momStudies(perm, rho) { return OUT.map((r) => { const y = perm.map((j) => r[1 + 2 * j]), se = perm.map((j) => r[2 + 2 * j]); return { label: r[0], y, se, V: y.map((_, i) => y.map((__, j) => (i === j ? se[i] * se[i] : rho * se[i] * se[j]))) }; }); }
function mvoFit(perm, data) {
  const lines = ['outcomes: ' + perm.map((j) => 'O' + (j + 1)).join(', ')].concat(data.map((r) => [r[0]].concat(perm.flatMap((j) => [Number.isNaN(r[1 + 2 * j]) ? 'NA' : r[1 + 2 * j], Number.isNaN(r[2 + 2 * j]) ? 'NA' : +(r[2 + 2 * j] ** 2).toFixed(6)])).join(', ')));
  const p = MVO.parseText(lines.join('\n')); assert.ok(!p.error, p.error);
  const f = MVO.fit(MVO.buildData(p.outcomes, p.rows, 0.3)); assert.notEqual(f.ok, false, f.error);
  const o = {}; f.outcomes.forEach((x) => { o[x.name] = x; }); return { o, logLik: f.logLik };
}

test('C016/C019 multi-outcome-ma and multivariate-outcomes: each outcome keeps its own values when the outcome columns are reordered and studies miss outcomes', () => {
  const a = MOM.fitKvariate(momStudies([0, 1, 2], 0.3), 3), b = MOM.fitKvariate(momStudies([2, 0, 1], 0.3), 3);
  assert.equal(a.ok, true); assert.equal(b.ok, true);
  [2, 0, 1].forEach((j, pos) => { near(b.mu[pos], a.mu[j], 1e-4, 'fitKvariate mu'); near(b.se[pos], a.se[j], 1e-4, 'fitKvariate se'); });
  const p = MOM.fitBivariate(momStudies([0, 1], 0.3), { rhoWithin: 0.3 }), q = MOM.fitBivariate(momStudies([1, 0], 0.3), { rhoWithin: 0.3 });
  near(q.mu[0], p.mu[1], 1e-4, 'fitBivariate mu'); near(q.mu[1], p.mu[0], 1e-4, 'fitBivariate mu'); near(q.se[0], p.se[1], 1e-4, 'fitBivariate se');
  const m = mvoFit([0, 1, 2], OUT), n = mvoFit([2, 0, 1], OUT), r = mvoFit([0, 1, 2], OUT.slice().reverse());
  for (const k of ['O1', 'O2', 'O3']) {
    assert.equal(m.o[k].k, 6, 'each outcome is reported by six of the seven studies');
    near(n.o[k].mu, m.o[k].mu, 1e-7, 'reordered outcomes ' + k); near(n.o[k].se, m.o[k].se, 1e-7, 'reordered outcomes se ' + k);
    near(r.o[k].mu, m.o[k].mu, 1e-7, 'reversed studies ' + k); near(r.o[k].se, m.o[k].se, 1e-7, 'reversed studies se ' + k);
  }
  near(n.logLik, m.logLik, 1e-8, 'joint log-likelihood');
  // the two engines agree with each other on the same data
  [0, 1, 2].forEach((j) => near(a.mu[j], m.o['O' + (j + 1)].mu, 2e-4, 'two engines, outcome ' + (j + 1)));
});

test('C021 multivariate-ma and multivariate-outcomes: a within-study covariance that is not symmetric or not positive definite is refused by name', () => {
  const mk = (c12, c21) => [[0.1, 0.2, 0.05], [0.3, 0.4, 0.06], [0.2, 0.1, 0.04], [0.5, 0.3, 0.05], [0.0, 0.2, 0.07]].map((r) => ({ y: [r[0], r[1]], S: [[r[2], c12], [c21, r[2]]] }));
  assert.ok(MV.fit(mk(0.01, 0.01)).mu.every(Number.isFinite));
  assert.throws(() => MV.fit(mk(0.2, 0.2)), /positive definite/);                 // covariance larger than both variances
  assert.throws(() => MV.fit(mk(0.01, 0.03)), /symmetric/);
  assert.throws(() => MV.fit(mk(0.05, 0.05).map((s) => ({ y: s.y, S: [[s.S[0][0], s.S[0][0]], [s.S[0][0], s.S[0][0]]] }))), /positive definite/);   // correlation exactly 1
  const two = [['a', 0.1, 0.05, 0.2, 0.05], ['b', 0.3, 0.06, 0.4, 0.06], ['c', 0.2, 0.04, 0.1, 0.04], ['d', 0.5, 0.05, 0.3, 0.05], ['e', 0, 0.07, 0.2, 0.07]];
  assert.match(MVO.parseText(two.map((r) => r.join(', ') + ', 1').join('\n')).error, /strictly between -1 and 1/);
  assert.match(MVO.parseText(two.map((r) => r.join(', ') + ', -1.2').join('\n')).error, /strictly between -1 and 1/);
  // three outcomes: each correlation is inside (-1, 1) but the matrix (0.9, 0.9, -0.9) has a negative eigenvalue
  const three = two.map((r) => r.concat([r[1] + 0.1, r[2]]));
  const p = MVO.parseText(three.map((r) => r.join(', ') + ', 0.9, 0.9, -0.9').join('\n')); assert.ok(!p.error, p.error);
  const f = MVO.fit(MVO.buildData(p.outcomes, p.rows, 0));
  assert.equal(f.ok, false); assert.match(f.error, /not positive definite/);
});

// ---- grouping ----
test('C018/C019 crossed-ma: combined groupings are not pasted keys, and each term and moderator keeps its own column', () => {
  const yi = [0.1, 0.3, 0.2, 0.5, 0.0, 0.4, 0.25, 0.35, 0.6, 0.15], vi = [0.02, 0.03, 0.025, 0.02, 0.03, 0.02, 0.03, 0.02, 0.025, 0.03];
  // (a_b, c) and (a, b_c) would both be "a_b_c" if pasted with "_": they must stay two groups (6 in all)
  const lab = ['a_b', 'a_b', 'a', 'a', 'x', 'x', 'y', 'y', 'z', 'z'], team = ['c', 'c', 'b_c', 'b_c', 'p', 'q', 'p', 'q', 'p', 'p'];
  assert.equal(CR.fit({ yi, vi, columns: { lab, team }, terms: ['lab:team'], method: 'REML', profile: false }).terms[0].levels, 7);
  const g = ['a', 'a', 'b', 'b', 'c', 'c', 'd', 'd', 'e', 'e'], rater = ['p', 'q', 'p', 'q', 'p', 'q', 'p', 'q', 'p', 'q'];
  const x1 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], x2 = [3, 1, 4, 1, 5, 9, 2, 6, 5, 3];
  const f = CR.fit({ yi, vi, columns: { g, rater }, terms: ['g', 'rater'], mods: { x1, x2 }, method: 'REML', profile: false });
  const h = CR.fit({ yi, vi, columns: { rater, g }, terms: ['rater', 'g'], mods: { x2, x1 }, method: 'REML', profile: false });
  assert.deepEqual(f.names, ['intercept', 'x1', 'x2']); assert.deepEqual(h.names, ['intercept', 'x2', 'x1']);
  near(h.beta[1], f.beta[2], 1e-8, 'x2 slope'); near(h.beta[2], f.beta[1], 1e-8, 'x1 slope'); near(h.se[1], f.se[2], 1e-8, 'x2 se');
  assert.equal(f.terms[0].levels, 5); assert.equal(f.terms[1].levels, 2); assert.equal(h.terms[0].levels, 2);
  near(h.terms[0].sigma2, f.terms[1].sigma2, 1e-6, 'rater variance');
  const idx = [7, 2, 9, 0, 4, 1, 8, 3, 6, 5], pk = (a) => idx.map((i) => a[i]);
  const s = CR.fit({ yi: pk(yi), vi: pk(vi), columns: { g: pk(g), rater: pk(rater) }, terms: ['g', 'rater'], mods: { x1: pk(x1), x2: pk(x2) }, method: 'REML', profile: false });
  f.beta.forEach((b, i) => { near(s.beta[i], b, 1e-8, 'shuffled rows beta'); near(s.se[i], f.se[i], 1e-8, 'shuffled rows se'); });
});

test('C004/C018 multilevel-ma engine: cluster labels are compared whole and row order does not matter', () => {
  const yi = [0.1, 0.3, 0.2, 0.5, 0.0, 0.4, 0.25, 0.35], vi = [0.02, 0.03, 0.025, 0.02, 0.03, 0.02, 0.03, 0.02];
  const rows = yi.map((y, i) => ({ cluster: ['1', '1', '01', '01', 'A', 'a', 'A', 'a'][i], y, v: vi[i] }));
  const f = ML.fit(rows);
  assert.equal(f.nClusters, 4);
  for (let s = 1; s <= 4; s++) { const g = ML.fit(shuffle(rows, s)); near(g.mu, f.mu, 1e-7, 'mu'); near(g.se, f.se, 1e-7, 'se'); near(g.sigma2Between, f.sigma2Between, 1e-6, 'between'); near(g.sigma2Within, f.sigma2Within, 1e-6, 'within'); }
});

// ---- time order ----
test('C004 sequential-ma engine: looks entered out of order are sorted together with their z values; two looks at the same information are refused', () => {
  const ordered = [{ t: 0.125, z: -1.667 }, { t: 0.374, z: -2.0 }, { t: 0.748, z: -3.0 }];
  const a = SEQ.computeBoundary(ordered, { alpha: 0.05, family: 'OBF', futility: false, beta: 0.2 });
  const b = SEQ.computeBoundary([ordered[1], ordered[2], ordered[0]], { alpha: 0.05, family: 'OBF', futility: false, beta: 0.2 });
  assert.deepEqual(b.looks.map((l) => [l.t, l.z, l.alpha_boundary, l.decision]), a.looks.map((l) => [l.t, l.z, l.alpha_boundary, l.decision]));
  assert.equal(b.decision, a.decision);
  assert.throws(() => SEQ.computeBoundary([ordered[0], { t: 0.125, z: -2 }, ordered[2]], { alpha: 0.05, family: 'OBF' }), /strictly increasing/);
});
