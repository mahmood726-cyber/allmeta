// brms bench, lane B (mixtures, model averaging, selection engines). brms fault classes run through the pages' engines:
//   C002  mixture / model-averaged likelihood summed on the probability scale (underflow to -Inf, 0/0)
//   C014  Bayes factor / model weights across models that did not see the same data
//   C006  integrals cut at a fixed bound;  C009  probabilities outside [0, 1]
//   C018  group labels joined with "_" merge distinct groups;  C004  results that depend on row order
//   and the neighbouring class "numeric constants in outcome units" (unit scaling).
// References for robma and bma-tau: independent quadrature (Python, trapezoid on log tau, 80,001 nodes).
// The pins claim only that these specific faults do not show on the tested inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const req = (p) => require(path.join(ROOT, p));
globalThis.AlmMaCore = req('shared/ma-core.js'); globalThis.AlmTail = req('shared/upper-tail.js'); globalThis.AlmStats = req('shared/stats-qt.js');
const R = req('shared/robma.js'), B = req('shared/bma-tau.js'), PANEL = req('pubbias-tests/selmodel-panel.js'), SEL = req('shared/selmodel.js');
const AK = req('shared/andrews-kasy.js'), PU = req('p-curve/puni-star.js'), TES = req('pubbias-tests/tes.js'), FSN = req('pubbias-tests/fsn.js');
const CO = req('shared/copas-core.js'), DH = req('shared/surrogate-daniels-hughes.js'), PT = req('shared/personalised-te.js'), EM = req('shared/everything-model.js');
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1e-300, Math.abs(b)), `${msg}: got ${a}, expected ${b}`);

function lcg(s) { return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296; }
function rn(u) { return Math.sqrt(-2 * Math.log(u() + 1e-300)) * Math.cos(2 * Math.PI * u()); }
function mk(k, mu, tau, seed, sc = 1) { const u = lcg(seed), y = [], s = []; for (let i = 0; i < k; i++) { const si = 0.1 + 0.3 * u(); y.push((mu + tau * rn(u) + si * rn(u)) * sc); s.push(si * sc); } return { y, s, v: s.map((x) => x * x) }; }
const rev = (d) => ({ y: d.y.slice().reverse(), s: d.s.slice().reverse(), v: d.v.slice().reverse() });

test('robma: marginal likelihoods on the log scale agree with quadrature, also where the plain scale underflows (C002)', () => {
  const k5 = mk(5, 0.3, 0.2, 1), a = R.analysis(k5.y, k5.s);
  const ref = { H0FE: -11.356283502304905, H1FE: -9.457135113956694, H0RE: -4.078821466014514, H1RE: -5.147964731639451 };
  for (const m in ref) near(a.logMarginal[m], ref[m], 1e-9, `k5 ${m}`);
  near(a.muMA, 0.04490400451, 1e-8, 'k5 model-averaged mean');
  // one study at y = 60 (600 SEs from the rest): H0FE is e^-179997, the posterior is still a distribution
  const x = R.analysis([60, 0.1, -0.2, 0.05], [0.1, 0.1, 0.1, 0.1]);
  near(x.logMarginal.H0FE, -179997.09041376086, 1e-12, 'extreme H0FE'); near(x.logMarginal.H1RE, -71.36255898656049, 1e-9, 'extreme H1RE');
  assert.equal(x.marginal.H0FE, 0, 'the plain-scale marginal underflows');
  const sum = (o) => Object.values(o).reduce((p, q) => p + q, 0);
  near(sum(x.postProb), 1, 1e-12, 'posterior model probabilities sum to 1'); near(x.postProb.H1RE, 0.6179181208258941, 1e-8, 'extreme P(H1RE)');
  assert.ok(Number.isFinite(x.logBfHetero) && x.logBfHetero > 1e5 && Number.isFinite(x.muMA));
  // 2,000 studies: every marginal is far below e^-745; log results stay finite and the weights sum to 1
  const big = mk(2000, 0.3, 0.2, 5), b = R.analysis(big.y, big.s);
  near(b.logMarginal.H1RE, -559.8113877290917, 1e-9, 'k=2000 H1RE'); near(sum(b.postProb), 1, 1e-12, 'k=2000 weights'); near(b.muMA, 0.2855984746, 1e-8, 'k=2000 mean');
  assert.ok(Number.isFinite(b.logBfEffect) && b.pInclEffect <= 1 && b.pInclEffect >= 0);
  // SE of 1e-8 beside ordinary studies
  const t = R.analysis([0.5, 0.5000001, 0.3], [1e-8, 1e-8, 0.2]);
  near(t.logMarginal.H1RE, 0.4091045907673072, 1e-8, 'tiny SE H1RE'); near(t.muMA, 0.4748158089, 1e-8, 'tiny SE mean');
});

test('robma: row order and refusals (C004, C014)', () => {
  const d = mk(8, 0.2, 0.1, 21), a = R.analysis(d.y, d.s), b = R.analysis(rev(d).y, rev(d).s);
  for (const m of ['H0FE', 'H1FE', 'H0RE', 'H1RE']) near(b.logMarginal[m], a.logMarginal[m], 1e-10, `row order ${m}`);
  // every model is computed from the same k studies: there is no per-model row dropping to make the Bayes factor compare different data
  assert.equal(a.k, 8);
  // an input the engine cannot integrate is reported as non-finite, not as a number
  const h = R.analysis([1e8 + 1, 1e8 - 1, 1e8], [1, 1, 1]);
  assert.ok(!Number.isFinite(h.muMA) && !Number.isFinite(h.postProb.H1RE), 'effects of 1e8 with SE 1: no number is reported');
  assert.throws(() => R.analysis([0.1, 0.2], [0.1, 0.1], { tauSD: 0 })); assert.throws(() => R.analysis([0.1, 0.2], [0.1, 0.1], { priors: [1, 0, 0, 0] }));
});

test('bma-tau: per-prior marginal likelihoods and weights agree with quadrature; weights are formed in logs (C002, C006)', () => {
  const k5 = mk(5, 0.3, 0.2, 1), models = B.defaultModels();
  const ref = { 'halfNormal(0.5)': [-3.8886021324228, 0.1889342774, 0.23405594], 'halfNormal(1.0)': [-4.1767829443512, 0.1843710127, 0.28123117], 'halfCauchy(0.5)': [-4.2261058883050, 0.1885142094, 0.25207836] };
  for (const m of models) if (ref[m.name]) { const f = B.fitModel(k5.y, k5.v, m.prior); near(f.logMarginalLik, ref[m.name][0], 1e-9, m.name + ' log marginal'); near(f.muHat, ref[m.name][1], 1e-8, m.name + ' mean'); near(f.sePost, ref[m.name][2], 1e-7, m.name + ' SD'); }
  // 2,000 studies: each marginal likelihood is about e^-558; the weights are still a distribution
  const big = mk(2000, 0.3, 0.2, 5), f = B.fit(big.y, big.v, models);
  near(f.perModel.reduce((s, p) => s + p.weight, 0), 1, 1e-12, 'weights sum to 1'); near(f.perModel[0].weight, 0.3462124399271894, 1e-6, 'halfNormal(0.5) weight'); near(f.sePost, 0.006776677311470209, 1e-6, 'BMA SD');
  // one study 600 SEs away: weights span 42 orders of magnitude and stay finite
  const x = B.fit([60, 0.1, -0.2, 0.05], [0.01, 0.01, 0.01, 0.01], models);
  assert.ok(x.perModel.every((p) => Number.isFinite(p.weight) && p.weight >= 0 && p.weight <= 1)); near(x.muHat, 14.9875, 1e-9, 'extreme mean');
  assert.equal(x.perModel.length, models.length, 'no prior model was dropped from the average');
  // the tau integral is not cut in outcome units: the same data in units of 1e-6 and 1e6 give the same flat-prior mean ratio
  for (const sc of [1e-6, 1e6]) { const d = mk(5, 0.3, 0.2, 1, sc), g = B.fitModel(d.y, d.v, B.uniform(5 * sc)); const g1 = B.fitModel(k5.y, k5.v, B.uniform(5)); near(g.muHat / sc, g1.muHat, 1e-9, `uniform prior scaled with the unit ${sc}: mean`); near(g.sePost / sc, g1.sePost, 1e-8, 'SD'); }
  // heavy-tailed prior with two studies: the SD does not exist and is reported as such, not as a number from a cut integral
  const two = B.fitModel([0.3, 0.5], [0.04, 0.04], B.halfCauchy(0.5)); assert.equal(two.sePost, Infinity);
  // row order
  const a = B.fit(k5.y, k5.v, models), r = B.fit(rev(k5).y, rev(k5).v, models); near(r.muHat, a.muHat, 1e-12, 'row order mean'); near(r.ci_lo, a.ci_lo, 1e-9, 'row order CrI');
});

test('selection engines: unit of the effects and row order do not change unit-free results (C004, unit class)', () => {
  const base = mk(12, 0.3, 0.15, 11), p1 = PANEL.fit(base.y, base.v, { type: 'stepfun', steps: [0.025] });
  const s1 = SEL.fit(base.y, base.v, { steps: [0.025], method: 'REML' }), u1 = PU.fit(base.y, base.v, { side: 'right' }), t1 = TES.tes(base.y, base.v, {}), f1 = FSN.fsn(base.y, base.v, { type: 'Rosenthal' });
  for (const sc of [1e-6, 1e-3, 1e3, 1e6]) {
    const d = mk(12, 0.3, 0.15, 11, sc), p = PANEL.fit(d.y, d.v, { type: 'stepfun', steps: [0.025] });
    near(p.mu / sc, p1.mu, 1e-5, `panel mu, unit ${sc}`); near(p.se / sc, p1.se, 1e-4, `panel SE, unit ${sc}`); near(p.tau2 / sc / sc, p1.tau2, 1e-4, 'panel tau2'); near(p.LRTp, p1.LRTp, 1e-5, 'panel LRT p');
    const s = SEL.fit(d.y, d.v, { steps: [0.025], method: 'REML' });   // what the pubbias-tests main table shows: delta, LRT p, adjusted mean
    near(s.mu / sc, s1.mu, 1e-4, `main-table mu, unit ${sc}`); near(s.delta[1], s1.delta[1], 1e-3, 'main-table delta'); near(s.LRTp, s1.LRTp, 1e-4, 'main-table LRT p');
    const u = PU.fit(d.y, d.v, { side: 'right' }); near(u.est / sc, u1.est, 1e-6, `p-uniform* estimate, unit ${sc}`); near(u.p0, u1.p0, 1e-6, 'p-uniform* p'); near(u.tau2 / sc / sc, u1.tau2, 1e-5, 'p-uniform* tau2');
    const t = TES.tes(d.y, d.v, {}); assert.equal(t.O, t1.O); near(t.E, t1.E, 1e-9, `TES expected, unit ${sc}`); near(t.pval, t1.pval, 1e-9, 'TES p');
    const f = FSN.fsn(d.y, d.v, { type: 'Rosenthal' }); assert.equal(f.fsnum, f1.fsnum); near(f.pval, f1.pval, 1e-9, 'FSN p');
  }
  const r = rev(base);
  near(PANEL.fit(r.y, r.v, { type: 'stepfun', steps: [0.025] }).mu, p1.mu, 1e-6, 'panel row order'); near(PU.fit(r.y, r.v, { side: 'right' }).est, u1.est, 1e-9, 'p-uniform* row order');
  near(TES.tes(r.y, r.v, {}).pval, t1.pval, 1e-12, 'TES row order'); assert.equal(FSN.fsn(r.y, r.v, { type: 'Rosenthal' }).fsnum, f1.fsnum);
  const c1 = CO.copas({ TE: base.y, seTE: base.s }), c2 = CO.copas({ TE: r.y, seTE: r.s }); near(c2.TE_adjust, c1.TE_adjust, 1e-9, 'copas row order'); near(c2.pval_rsb_adj, c1.pval_rsb_adj, 1e-9, 'copas row order p');
});

test('selection engines: degenerate inputs are refused or flagged, cell probabilities stay in [0, 1] (C009)', () => {
  assert.throws(() => PANEL.fit([0.3, 0.5], [0.01, 0.02], { type: 'stepfun', steps: [0.025] }), /too small/);
  const allSig = AK.fit([0.5, 0.6, 0.55, 0.7, 0.45], [0.1, 0.1, 0.1, 0.1, 0.1], { cutoffs: [1.96], symmetric: true }); assert.ok(allSig.refused && /reference cell/.test(allSig.reason));
  const noneSig = AK.fit([0.05, -0.06, 0.02, 0.01, -0.04], [0.1, 0.1, 0.1, 0.1, 0.1], { cutoffs: [1.96], symmetric: true }); assert.ok(noneSig.refused);
  assert.ok(AK.fit([0.3, 0.5], [0.1, 0.1], { cutoffs: [1.96], symmetric: true }).refused);
  assert.throws(() => PU.fit([0.3], [0.01], { side: 'right' })); assert.throws(() => FSN.fsn([0.3], [0.01], { type: 'Rosenthal' }));
  // z = 40 studies: likelihood terms far in the tail; the fit is finite and the selection weight sits on its bound, as flagged
  const z = PANEL.fit([4, 4.1, 3.9, 4.05, 0.1], [0.01, 0.01, 0.01, 0.01, 0.01], { type: 'stepfun', steps: [0.025] });
  assert.ok(Number.isFinite(z.mu) && Number.isFinite(z.ll) && z.LRTp >= 0 && z.LRTp <= 1);
  // step-model normaliser A = sum delta_j P(cell j) is a probability-weighted sum: positive and at most max(delta) on a sweep
  let s = 3; const u = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
  for (let i = 0; i < 2000; i++) {
    const mu = (u() - 0.5) * 20, tau2 = Math.pow(10, (u() - 0.5) * 8), v = Math.pow(10, (u() - 0.5) * 8), y = mu + (u() - 0.5) * 10 * Math.sqrt(v + tau2), d = Math.pow(10, (u() - 0.5) * 6);
    const nll = SEL._negLL([y], [v], [0.025], mu, tau2, [1, d]), dens = -0.5 * Math.log(2 * Math.PI * (v + tau2)) - (y - mu) * (y - mu) / (2 * (v + tau2));
    const pOne = 1 - SEL._Phi(y / Math.sqrt(v)), w = pOne >= 0.025 ? d : 1, logA = Math.log(w) + dens + nll;   // nll = -(log w + dens - log A)
    assert.ok(Number.isFinite(nll) && logA <= Math.log(Math.max(1, d)) + 1e-6 && logA >= Math.log(Math.min(1, d)) - 1e-6, `normaliser outside [min delta, max delta]: log A = ${logA}, delta = ${d}`);
  }
});

test('surrogate, personalised-te, everything-model: labels, units and row order (C018, C004, unit class)', () => {
  const pairs = [[0.2, 0.15, 0.1, 0.12, 0.3], [0.5, 0.42, 0.12, 0.15, 0.2], [0.1, 0.02, 0.09, 0.1, 0.4], [0.8, 0.6, 0.2, 0.22, 0.1], [0.35, 0.33, 0.1, 0.11, 0.3], [0.6, 0.4, 0.15, 0.2, 0.25]].map((a, i) => ({ label: 'T' + i, s: a[0], f: a[1], seS: a[2], seF: a[3], rho: a[4] }));
  const d1 = DH.fit({ pairs }), d2 = DH.fit({ pairs: pairs.slice().reverse() });
  assert.ok(d1.ok); near(d2.beta.mean, d1.beta.mean, 1e-9, 'Daniels-Hughes row order'); near(d1.beta.mean, 0.7892412, 1e-6, 'DH slope');
  // priors scaled with the unit: slope and P(beta > 0) unchanged; priors left in the old unit: the page says so
  const big = pairs.map((p) => ({ ...p, s: p.s * 1e3, f: p.f * 1e3, seS: p.seS * 1e3, seF: p.seF * 1e3 }));
  const sc = DH.fit({ pairs: big, alphaSD: Math.sqrt(1000) * 1e3, tauPrior: { type: 'uniform', max: 2e3 } }); near(sc.beta.mean, d1.beta.mean, 1e-7, 'DH unit, scaled priors'); near(sc.pBetaPositive, d1.pBetaPositive, 1e-7, 'DH P(beta>0)');
  const un = DH.fit({ pairs: big }); assert.ok(un.ok && un.notes.length >= 1 && /unit/.test(un.notes.join(' ')), 'unscaled priors at 1000x units carry a note');
  // a result the quadrature cannot support is refused
  const tiny = DH.fit({ pairs: pairs.map((p, i) => (i < 2 ? { ...p, seS: 1e-8, seF: 1e-8 } : p)) }); assert.ok(tiny.ok === false && /no result is shown|numerical/.test(tiny.error));

  const rows = []; ['A', 'B', 'C'].forEach((g, gi) => { for (let i = 0; i < 4; i++) rows.push({ study: 'S' + i, subgroup: g, yi: 0.2 + 0.15 * gi + 0.05 * ((i * 7 + gi * 3) % 5 - 2), vi: 0.01 + 0.005 * i }); });
  const p1 = PT.fit(rows), relab = PT.fit(rows.map((r) => ({ ...r, subgroup: r.subgroup === 'A' ? 'a_b' : r.subgroup === 'B' ? 'a' : 'b', study: r.study === 'S0' ? 'a_b' : r.study === 'S1' ? 'a' : r.study })));
  assert.deepEqual(Object.keys(relab.subgroups).sort(), ['a', 'a_b', 'b'], 'labels a_b, a and b stay three subgroups');
  near(relab.subgroups.a_b.yi_pooled, p1.subgroups.A.yi_pooled, 1e-12, 'subgroup a_b pooled'); near(relab.subgroups.b.yi_pooled, p1.subgroups.C.yi_pooled, 1e-12, 'subgroup b pooled');
  const pr = PT.fit(rows.slice().reverse()); for (const g of ['A', 'B', 'C']) near(pr.subgroups[g].yi_pooled, p1.subgroups[g].yi_pooled, 1e-12, 'personalised-te row order');
  const pm = PT.fit(rows.map((r) => ({ ...r, yi: r.yi * 1e-6, vi: r.vi * 1e-12 }))); for (const g of ['A', 'B', 'C']) { near(pm.subgroups[g].yi_pooled / 1e-6, p1.subgroups[g].yi_pooled, 1e-9, 'personalised-te unit'); near(pm.subgroups[g].se_pooled / 1e-6, p1.subgroups[g].se_pooled, 1e-9, 'personalised-te unit SE'); }

  const er = []; for (let i = 0; i < 6; i++) for (const t of [2019, 2021]) for (const o of ['mort', 'mi']) er.push({ study: 'S' + i, time: t, outcome: o, yi: -0.2 + (o === 'mi' ? 0.1 : 0) + 0.03 * ((i * 5 + t) % 7 - 3), vi: 0.02 + 0.004 * i, rob: i % 2 ? 'high' : 'low' });
  const e1 = EM.fit(er), e2 = EM.fit(er.map((r) => ({ ...r, study: r.study === 'S0' ? 'a_b' : r.study === 'S1' ? 'a' : r.study, outcome: r.outcome === 'mort' ? 'c' : 'b_c' })));
  near(e2.mu.c.estimate, e1.mu.mort.estimate, 1e-12, 'everything-model: outcome labels c and b_c with studies a_b and a are not merged'); near(e2.mu.b_c.estimate, e1.mu.mi.estimate, 1e-12, 'second outcome');
  for (const scl of [1e-6, 1e6]) { const e = EM.fit(er.map((r) => ({ ...r, yi: r.yi * scl, vi: r.vi * scl * scl }))); near(e.mu.mort.estimate / scl, e1.mu.mort.estimate, 1e-6, `everything-model unit ${scl}`); near(e.mu.mort.se / scl, e1.mu.mort.se, 1e-6, 'SE'); near(e.gamma['2021'].estimate / scl, e1.gamma['2021'].estimate, 1e-5, 'period effect'); }
});
