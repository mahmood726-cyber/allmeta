// Lane B (Bayesian network pages) against the fault classes of the 23 Dec 2026 audit of gemtc, BUGSnet, bnma,
// pcnetmeta, nmaINLA and multinma. These tests PIN the classes that bayesian-nma does not show on the tested inputs
// (main fcd0b4e). The classes it did share are fixed, fail-first, in their own PRs (see
// r-package-bug-registers/allmeta-nma-lanes/LANE_B.md). Nothing here states that an R package has a fault.
// The page's code is run as shipped: mcmc-engine.js / mcmc-panel.js by require, the quick analysis out of index.html.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadPage } from './helpers/page-vm.mjs';
const require = createRequire(import.meta.url);
const P = require('../../../../bayesian-nma/mcmc-panel.js');
const E = require('../../../../bayesian-nma/mcmc-engine.js');
const RUN = { nChain: 4, nAdapt: 2000, nIter: 10000, seed: 1 };
const SMOKING = P.EXAMPLES.smoking.text.split('\n');
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (tolerance ${tol})`);
const mc = (a, b) => 6 * Math.hypot(a.mcse, b.mcse);

// ---- MCMC panel ----------------------------------------------------------------------------------------------------
test('B12 class: contrast data with a true difference of 3 give 3 (fixed and random effects)', () => {
  let t = ''; for (let i = 1; i <= 4; i++) t += `${i}, A, NA, NA\n${i}, B, 3, 0.3\n`;
  const f = P.analyse(t, 'contrast', { ...RUN, linearModel: 'fixed' }), r = P.analyse(t, 'contrast', RUN);
  near(f.vsRef[0].mean, 3, 0.01, 'fixed'); near(f.vsRef[0].sd, 0.15, 0.005, 'fixed SD = 0.3 / sqrt(4)');
  near(r.vsRef[0].mean, 3, 0.02, 'random');
  assert.equal(f.vsRef[0].name, 'd.A.B');
});

test('N02 class: every study three-arm, the third arm is estimated where the data put it', () => {
  // T3 - T1 = 3.0, 3.1, 2.9; T2 - T1 = -0.1, 0.1, 0.0; identical covariance in each study, so the fixed-effect answer
  // is the plain mean of the three vectors, with variance S / 3
  const d = [[-0.1, 3], [0.1, 3.1], [0, 2.9]]; let t = '';
  d.forEach((r, i) => { t += `${i + 1}, T1, NA, 0.2\n${i + 1}, T2, ${r[0]}, 0.4\n${i + 1}, T3, ${r[1]}, 0.4\n`; });
  const f = P.analyse(t, 'contrast', { ...RUN, linearModel: 'fixed' }), r = P.analyse(t, 'contrast', RUN);
  const [d2, d3] = f.vsRef; assert.equal(d2.name, 'd.T1.T2'); assert.equal(d3.name, 'd.T1.T3');
  near(d2.mean, 0, 0.012, 'T2'); near(d3.mean, 3, 0.012, 'T3');
  near(d2.sd, 0.4 / Math.sqrt(3), 0.006, 'SD of T2'); near(d3.sd, 0.4 / Math.sqrt(3), 0.006, 'SD of T3');
  near(r.vsRef[1].mean, 3, 0.02, 'T3, random effects');
  // N01 class: pD of the fixed-effect model is the number of effects; DIC = Dbar + pD; data points = contrasts
  near(f.dic.pD, 2, 0.1, 'pD'); near(f.dic.DIC, f.dic.Dbar + f.dic.pD, 1e-9, 'DIC'); assert.equal(f.dic.dataPoints, 6);
});

test('N01 class: with multi-arm contrast studies, pD equals mean deviance minus deviance at the posterior mean', () => {
  const t = '1, T1, NA, NA\n1, T2, -0.1, 0.4\n2, T1, NA, NA\n2, T2, 0.1, 0.4\n3, T1, NA, 0.3162\n3, T2, -0.2, 0.5\n3, T3, 0.1, 0.5\n4, T1, NA, 0.3162\n4, T2, 0.2, 0.45\n4, T3, -0.1, 0.45\n5, T1, NA, 0.3162\n5, T2, 0.1, 0.5\n5, T3, 0.25, 0.5';
  const parsed = P.parse(t, 'contrast'), mdl = P.buildModel(parsed, { linearModel: 'fixed' }), res = E.run(mdl, { ...RUN, nIter: 20000 });
  // deviance at the posterior mean of the effects, from the model's own design rows and precision matrices
  const b = res.basic.map(c => c.mean); let D = 0;
  mdl.studies.forEach(s => { const del = s.Z.map(z => z.reduce((a, x, e) => a + x * b[e], 0)); for (let k = 0; k < del.length; k++) for (let j = 0; j < del.length; j++) D += (s.m[k] - del[k]) * s.Omega[k][j] * (s.m[j] - del[j]); });
  near(res.dic.pD, res.dic.Dbar - D, 1e-6, 'pD'); near(res.dic.pD, 2, 0.1, 'pD is the number of effects'); assert.equal(res.dic.dataPoints, 8);
  const rr = E.run(P.buildModel(parsed, {}), RUN); near(rr.dic.DIC, rr.dic.Dbar + rr.dic.pD, 1e-9, 'DIC, random effects');
  assert.ok(rr.dic.pD > 0 && rr.dic.pD < 8, `random-effects pD ${rr.dic.pD} lies between 0 and the number of data points`);
});

test('G03, G04, N03 classes: ranks add up, directions mirror, B vs C is minus C vs B and matches the draws', () => {
  const parsed = P.parse(SMOKING.join('\n'), 'binom'), res = E.run(P.buildModel(parsed, {}), RUN);
  const lo = E.ranking(res, 'low'), hi = E.ranking(res, 'high'), T = 4;
  for (const r of [lo, hi]) { r.forEach(x => near(x.probs.reduce((a, b) => a + b, 0), 1, 1e-12, 'row')); for (let k = 0; k < T; k++) near(r.reduce((a, x) => a + x.probs[k], 0), 1, 1e-12, 'column'); }
  lo.forEach((x, i) => { near(x.sucra + hi[i].sucra, 1, 1e-12, 'SUCRA'); assert.deepEqual(x.probs, hi[i].probs.slice().reverse()); });
  assert.ok(hi[0].pBest < 0.01 && lo[0].pBest > 0.8, 'A (no contact) has the lowest quit rate: best only if lower is better');
  const bc = res.relative.find(c => c.t1 === 'B' && c.t2 === 'C'), cb = res.relative.find(c => c.t1 === 'C' && c.t2 === 'B');
  assert.equal(bc.name, 'd.B.C'); near(bc.mean, -cb.mean, 1e-12, 'mean'); near(bc.q025, -cb.q975, 1e-12, 'lower limit'); near(bc.q975, -cb.q025, 1e-12, 'upper limit');
  const iB = res.model.trts.indexOf('B'), iC = res.model.trts.indexOf('C'), draws = [];
  res.samples.d.forEach(ch => { for (let i = 0; i < ch[0].length; i++) draws.push(ch[iC][i] - ch[iB][i]); }); draws.sort((a, b) => a - b);
  near(bc.mean, draws.reduce((a, b) => a + b, 0) / draws.length, 1e-12, 'mean of the draws'); near(bc.q025, E._quantile(draws, 0.025), 1e-12, '2.5% of the draws');
  assert.ok(bc.mean > 0, 'C (individual counselling) against B (self-help) is positive, as in the arm counts');
  const csv = P.toCSV(P.report(parsed, res, 'high'));
  assert.ok(csv.includes('d.X.Y = Y against X') && csv.includes(`d.B.C,${bc.mean}`));
});

test('row order, arm order and the reference (B01, multinma 1, 7, 8 classes): same answer within Monte Carlo error, DIC included', () => {
  const a = P.analyse(SMOKING.join('\n'), 'binom', RUN), b = P.analyse(SMOKING.slice().reverse().join('\n'), 'binom', RUN);
  let s = 7; const sh = SMOKING.slice().sort(() => { s = (s * 16807) % 2147483647; return (s % 2) - 0.5; }), c = P.analyse(sh.join('\n'), 'binom', RUN);
  for (const o of [b, c]) {
    a.vsRef.forEach((x, i) => { assert.equal(o.vsRef[i].name, x.name); near(o.vsRef[i].mean, x.mean, mc(x, o.vsRef[i]), x.name); near(o.vsRef[i].sd / x.sd, 1, 0.04, x.name + ' SD'); });
    near(o.sd.mean, a.sd.mean, mc(a.sd, o.sd), 'sd.d'); near(o.dic.Dbar, a.dic.Dbar, 0.6, 'Dbar'); near(o.dic.pD, a.dic.pD, 0.6, 'pD');
    assert.equal(o.dic.dataPoints, 50);
  }
  const rc = P.analyse(SMOKING.join('\n'), 'binom', { ...RUN, reference: 'C' }), ca = rc.vsRef.find(x => x.t2 === 'A'), ac = a.vsRef.find(x => x.t2 === 'C');
  assert.equal(rc.reference, 'C'); assert.equal(ca.name, 'd.C.A'); near(ca.mean, -ac.mean, mc(ca, ac), 'A against C = minus C against A');
  // the same input and seed give the same digits
  assert.deepEqual(P.analyse(SMOKING.join('\n'), 'binom', RUN).vsRef.map(x => x.mean), a.vsRef.map(x => x.mean));
});

test('names (B03, multinma 4, 5, 13, 14, 43-47 classes): prefixes, colons, brackets and underscores change nothing but the labels', () => {
  const ref = P.analyse(SMOKING.join('\n'), 'binom', RUN);
  const map = { A: 'Drug A', B: 'Drug AB', C: 'a:b[1]', D: 'a_b_1_' };     // same sort order as A, B, C, D, so the same random numbers
  const r = P.analyse(SMOKING.map(l => { const p = l.split(', '); p[1] = map[p[1]]; return p.join(', '); }).join('\n'), 'binom', RUN);
  assert.deepEqual(r.treatments, ['Drug A', 'Drug AB', 'a:b[1]', 'a_b_1_']);
  assert.deepEqual(r.vsRef.map(c => c.name), ['d.Drug A.Drug AB', 'd.Drug A.a:b[1]', 'd.Drug A.a_b_1_']);
  r.vsRef.forEach((c, i) => assert.equal(c.mean, ref.vsRef[i].mean));
  assert.deepEqual(r.ranking.map(x => x.pBest), ref.ranking.map(x => x.pBest));
  // studies whose names differ only by ":", "_" or brackets stay three studies; so do I / II / III and 1 / 10 / 2
  const st = P.analyse('s:1, A, 10, 100\ns:1, B, 20, 100\ns_1, A, 12, 100\ns_1, B, 22, 100\ns[1], A, 9, 100\ns[1], B, 19, 100', 'binom', RUN);
  assert.equal(st.nStudies, 3);
  const num = P.analyse('s1, 1, 10, 100\ns1, 2, 20, 100\ns2, 2, 20, 100\ns2, 10, 40, 100\ns3, 1, 12, 100\ns3, 10, 35, 100', 'binom', { ...RUN, linearModel: 'fixed' });
  assert.deepEqual(num.treatments, ['1', '10', '2']); assert.equal(num.reference, '1');
  const d10 = num.vsRef.find(c => c.name === 'd.1.10'), d2 = num.vsRef.find(c => c.name === 'd.1.2');
  assert.ok(d10.mean > d2.mean && d2.mean > 0, 'treatment 10 has the most events, then 2, then 1');
  const rom = P.analyse('s1, I, 10, 100\ns1, II, 20, 100\ns2, II, 20, 100\ns2, III, 40, 100\ns3, I, 12, 100\ns3, III, 35, 100', 'binom', { ...RUN, linearModel: 'fixed' });
  assert.deepEqual(rom.treatments, ['I', 'II', 'III']);
  near(rom.vsRef.find(c => c.t2 === 'III').mean, d10.mean, mc(d10, rom.vsRef.find(c => c.t2 === 'III')), 'III = 10 relabelled');
});

test('units (G02, P01, B07, B08 classes): rescaling a mean outcome rescales the answer; the unit of exposure time changes nothing', () => {
  const rows = [[1, 'A', 1.0, 0.2], [1, 'B', 2.0, 0.2], [2, 'A', 1.2, 0.2], [2, 'B', 2.1, 0.2], [3, 'A', 1.1, 0.2], [3, 'B', 2.2, 0.2], [4, 'B', 2.0, 0.2], [4, 'C', 3.5, 0.2], [5, 'A', 1.0, 0.2], [5, 'C', 3.0, 0.2]];
  const txt = k => rows.map(r => `${r[0]}, ${r[1]}, ${r[2] * k}, ${r[3] * k}`).join('\n');
  const a = P.analyse(txt(1), 'normal', RUN), b = P.analyse(txt(1000), 'normal', RUN);
  near(b.omScale / 1000, a.omScale, 1e-9, 'om.scale'); near(b.sdUpper / 1000, a.sdUpper, 1e-9, 'upper limit of the heterogeneity SD');
  // the sampler's random stream is not the same at the two scales, so the comparison is within Monte Carlo error
  a.vsRef.forEach((c, i) => { near(b.vsRef[i].mean / 1000, c.mean, 6 * Math.hypot(c.mcse, b.vsRef[i].mcse / 1000), c.name); near(b.vsRef[i].sd / 1000 / c.sd, 1, 0.06, c.name + ' SD'); });
  near(b.sd.mean / 1000, a.sd.mean, 6 * Math.hypot(a.sd.mcse, b.sd.mcse / 1000), 'sd.d'); near(b.dic.Dbar, a.dic.Dbar, 0.6, 'Dbar'); near(b.dic.pD, a.dic.pD, 0.6, 'pD');
  const diet = P.EXAMPLES.dietfat.text, months = diet.split('\n').map(l => { const p = l.split(', '); p[3] = String(+p[3] * 12); return p.join(', '); }).join('\n');
  const y = P.analyse(diet, 'poisson', RUN), m = P.analyse(months, 'poisson', RUN);
  near(m.omScale, y.omScale, 1e-9, 'om.scale'); near(m.vsRef[0].mean, y.vsRef[0].mean, mc(y.vsRef[0], m.vsRef[0]), 'log rate ratio'); near(m.sd.mean, y.sd.mean, mc(y.sd, m.sd), 'sd.d');
});

test('edge cases (multinma 17, 58, 73-76, 88, 89 classes): one chain, one study, a single-arm study, two arms of one treatment', () => {
  const one = P.analyse(SMOKING.join('\n'), 'binom', { ...RUN, nChain: 1 });
  assert.equal(one.run.nChain, 1); assert.ok(one.warnings.some(w => /One chain only/.test(w))); assert.equal(one.ranking.length, 4);
  one.ranking.forEach(x => near(x.probs.reduce((a, b) => a + b, 0), 1, 1e-12, 'rank probabilities with one chain'));
  const single = P.analyse('1, A, 10, 100\n1, B, 20, 100', 'binom', { ...RUN, linearModel: 'fixed' });
  near(single.vsRef[0].mean, Math.log((20 / 80) / (10 / 90)), 0.06, 'one study, log odds ratio');
  assert.match(P.parse('1, A, 10, 100\n1, B, 20, 100\n2, A, 5, 50', 'binom').errors.join(' '), /Study 2 has one arm only/);
  assert.match(P.parse('1, A, 10, 100\n1, A, 20, 100\n1, B, 20, 100', 'binom').errors.join(' '), /already has an arm of A/);
  assert.throws(() => P.analyse('1, A, 10, 100\n1, B, 20, 100\n2, C, 5, 50\n2, D, 9, 50', 'binom', RUN), /not connected/);
  assert.throws(() => P.analyse('1, A, 10, 100\n1, B, 10, 100', 'binom', RUN), /no difference between any two arms/);
  for (const bad of ['1, A, Infinity, 1\n1, B, 5, 1', '1, A, 1, Infinity\n1, B, 5, 1', '1, A, NaN, 1\n1, B, 5, 1']) assert.ok(P.parse(bad, 'normal').errors.length > 0, bad);
  // zero and 100% events are analysed as counts (no continuity correction enters the likelihood) and mirror each other
  const zero = P.analyse('1, A, 0, 50\n1, B, 10, 100\n2, A, 5, 50\n2, B, 12, 100', 'binom', { ...RUN, linearModel: 'fixed' });
  const full = P.analyse('1, A, 50, 50\n1, B, 90, 100\n2, A, 45, 50\n2, B, 88, 100', 'binom', { ...RUN, linearModel: 'fixed' });
  near(zero.vsRef[0].mean, -full.vsRef[0].mean, mc(zero.vsRef[0], full.vsRef[0]), 'events and non-events swapped');
});

// ---- quick analysis (weighted least squares on contrasts) ------------------------------------------------------------
test('quick analysis: row order, direction of a row, reference, names and unit (B01, B03, I02, I03 classes)', () => {
  const p = loadPage('bayesian-nma/index.html', { shared: ['shared/upper-tail.js'], pick: s => s.includes('function fitNMA(') });
  const base = 'A, B, -0.3, 0.1\nA, C, -0.5, 0.12\nB, C, -0.15, 0.1\nA, D, -0.7, 0.2\nC, D, -0.1, 0.15\nB, D, -0.5, 0.2';
  const f = (t, ref = 'A') => p.ctx.__almBNMA(t, ref, 'negative'), ref = f(base);
  const same = (r, m = x => x) => { for (const t of ref.trts) { near(r.estimates[m(t)].est, ref.estimates[t].est, 1e-12, t); near(r.estimates[m(t)].se, ref.estimates[t].se, 1e-12, t + ' SE'); near(r.sucra[m(t)], ref.sucra[t], 1e-12, t + ' SUCRA'); } };
  same(f(base.split('\n').reverse().join('\n')));
  same(f(base.split('\n').map((l, i) => { const q = l.split(', '); return i % 2 ? [q[1], q[0], String(-q[2]), q[3]].join(', ') : l; }).join('\n')));     // "B, A, +0.3" is "A, B, -0.3"
  const names = { A: 'Drug A', B: 'Drug AB', C: 'a:b[1]', D: 'a_b_1_' };
  same(f(base.split('\n').map(l => { const q = l.split(', '); return [names[q[0]], names[q[1]], q[2], q[3]].join(', '); }).join('\n'), 'Drug A'), t => names[t]);
  const big = f(base.split('\n').map(l => { const q = l.split(', '); return [q[0], q[1], q[2] * 1000, q[3] * 1000].join(', '); }).join('\n'));
  for (const t of ref.trts) { near(big.estimates[t].est / 1000, ref.estimates[t].est, 1e-12, t); near(big.sucra[t], ref.sucra[t], 1e-12, t); }
  const d = f(base, 'D');                                             // another reference: every contrast shifts by the same amount
  for (const t of ref.trts) near(d.estimates[t].est - d.estimates.A.est, ref.estimates[t].est, 1e-12, t + ' against A, from reference D');
  // treatment codes with gaps (1, 2, 4, 10), a comparison between two non-reference treatments
  const ids = p.ctx.__almBNMA('1, 2, -1, 0.1\n1, 4, -2, 0.1\n2, 4, -1, 0.1\n10, 4, 0.5, 0.1', '1', 'positive');
  near(ids.estimates['2'].est, 1, 1e-12, '2 against 1'); near(ids.estimates['4'].est, 2, 1e-12, '4 against 1'); near(ids.estimates['10'].est, 2.5, 1e-12, '10 against 1');
});
