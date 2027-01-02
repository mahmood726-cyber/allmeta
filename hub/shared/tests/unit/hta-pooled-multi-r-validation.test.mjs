// HTA pooledMulti.js (several strategies from treatment effects with a covariance) against an independent base-R reference
// (hta-pooled-multi-r-validation.R, written from the model description alone) and, through the R script HTA/validation/pooled-multi-real-packages.R,
// against dampack::calculate_icers, BCEA (multi-strategy CEAC/CEAF/EVI) and hesim::cea. Plus checks that need no R.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadHTA, CORE, relDiff } from './_hta_load.mjs';

const { PooledMulti: X, PooledModel: M } = loadHTA([...CORE, 'engine/pooledModel.js', 'engine/pooledMulti.js'], ['PooledMulti', 'PooledModel']);
const here = path.dirname(fileURLToPath(import.meta.url));
const fx = JSON.parse(fs.readFileSync(path.join(here, 'hta-pooled-multi-r-validation.json'), 'utf8'));
const A = (x) => Array.from([].concat(x));
const near = (got, want, tol, msg) => { if (want === null) return assert.ok(got === null, msg + ': expected null, got ' + got); assert.ok(relDiff(got, want) <= tol || Math.abs(got - want) <= tol, `${msg}: ${got} vs R ${want}`); };
const sameFrontier = (got, e, tag, tol = 1e-10) => {
  assert.deepEqual(Array.from(got.status), A(e.status), tag + ' status'); assert.deepEqual(Array.from(got.frontier), A(e.frontier), tag + ' frontier');
  A(e.icer).forEach((v, i) => near(got.icer[i], v, tol, tag + ' icer' + i)); A(e.incCost).forEach((v, i) => near(got.incCost[i], v, tol, tag + ' incCost' + i)); A(e.incEffect).forEach((v, i) => near(got.incEffect[i], v, tol, tag + ' incEffect' + i));
};
const base = () => ({ effect: { measure: 'HR' }, baseline: { pEvent: 0.15, dBg: 0.02, dProg: 0.2 }, costs: { well: 800, prog: 4000 }, utilities: { well: 0.85, prog: 0.6 }, settings: { horizon: 10, counting: 'life-table', discountCosts: 0.035, discountQalys: 0.035 },
  strategies: [{ name: 'Usual care', drug: 500, logEst: 0 }, { name: 'A', drug: 6000, logEst: Math.log(0.7), se: 0.1 }, { name: 'B', drug: 9000, logEst: Math.log(0.6), se: 0.12 }, { name: 'C', drug: 20000, logEst: Math.log(0.55), se: 0.15 }],
  cov: [[0.01, 0.005, 0.005], [0.005, 0.0144, 0.005], [0.005, 0.005, 0.0225]], effectExtra: { tau2: 0.02, df: 4 }, uncertainty: { pEvent: 0.03, uWell: 0.03, cProg: 800, drug: [50, 600, 900, 2000] } });

test('R reference file has the agreed coverage', () => {
  assert.ok(fx.frontier.length >= 30 && fx.det.length >= 24 && fx.psa.length === 4);
  const ns = new Set(fx.frontier.map(c => c.names.length)); [2, 3, 4, 5, 8].forEach(n => assert.ok(ns.has(n), 'frontier n=' + n));
  const st = (s) => fx.frontier.some(c => c.expected.status.includes(s)); ['D', 'ED', 'ND'].forEach(s => assert.ok(st(s), s));
  ['HR', 'RR', 'OR'].forEach(m => assert.ok(fx.det.some(c => c.spec.effect.measure === m), m)); ['life-table', 'beginning', 'end'].forEach(m => assert.ok(fx.det.some(c => c.spec.settings.counting === m), m));
  assert.ok(fx.det.some(c => c.expected.capped.some(Boolean)), 'a capped case');
});

test('frontier: every case matches the R reference (strong dominance, extended dominance, ties, identical strategies)', () => {
  fx.frontier.forEach((c, i) => sameFrontier(X.frontier(c.names, c.cost, c.effect), c.expected, 'frontier ' + (i + 1)));
});

test('deterministic cases: progression risks, costs, QALYs, state traces, cap and frontier match R', () => {
  fx.det.forEach((c, i) => {
    const r = X.run(c.spec, null), e = c.expected, tag = 'det ' + (i + 1);
    if (c.spec.effect.measure === 'OR' && c.spec.baseline.pEvent <= 0) {   // the R reference returns 0; the page refuses, as the existing Markov path does (an odds ratio cannot change a risk of 0)
      assert.ok(r.errors.some(x => /odds ratio/.test(x)), tag + ' must be refused with a message about the odds ratio'); return;
    }
    assert.equal(r.errors.length, 0, tag + ' ' + r.errors.join('|'));
    A(e.pe).forEach((v, j) => near(r.pe[j], v, 1e-12, tag + ' pe' + j)); A(e.cost).forEach((v, j) => near(r.cost[j], v, 1e-10, tag + ' cost' + j)); A(e.qaly).forEach((v, j) => near(r.qaly[j], v, 1e-10, tag + ' qaly' + j));
    assert.deepEqual(Array.from(r.capped), A(e.capped), tag + ' capped');
    e.trace.forEach((tr, j) => tr.forEach((row, t) => A(row).forEach((v, k) => near(r.trace[j][t][k], v, 1e-12, tag + ` trace ${j},${t},${k}`))));
    sameFrontier(r.frontier, e.frontier, tag + ' frontier', 1e-9);
  });
});

test('probabilistic cases match R draw by draw, and in means, frontier of means, CEAC, CEAF, EVPI', () => {
  fx.psa.forEach((c, i) => {
    const spec = { ...c.spec, cov: c.cov }, cost = [], qaly = [], tag = 'psa ' + (i + 1);
    c.draws.forEach((d, j) => { const r = X.run(spec, d); assert.equal(r.errors.length, 0, tag + ' draw ' + j + ' ' + r.errors.join('|')); cost.push(r.cost); qaly.push(r.qaly);
      A(c.expected.cost[j]).forEach((v, k) => near(r.cost[k], v, 1e-9, `${tag} cost ${j},${k}`)); A(c.expected.qaly[j]).forEach((v, k) => near(r.qaly[k], v, 1e-9, `${tag} qaly ${j},${k}`)); });
    const s = X.summarise(spec.strategies.map(x => x.name), cost, qaly, A(c.wtp)), e = c.expected;
    A(e.meanCost).forEach((v, k) => near(s.meanCost[k], v, 1e-9, tag + ' meanCost')); A(e.meanQaly).forEach((v, k) => near(s.meanQaly[k], v, 1e-9, tag + ' meanQaly'));
    sameFrontier(s.frontier, e.frontierOfMeans, tag + ' frontier of means', 1e-8);
    A(c.wtp).forEach((w, k) => { A(e.ceac[k]).forEach((v, m) => near(s.ceac[k][m], v, 1e-12, `${tag} ceac ${k},${m}`)); near(s.ceaf[k], A(e.ceaf)[k], 1e-12, tag + ' ceaf' + k); assert.equal(s.ceafStrategy[k], A(e.ceafStrategy)[k], tag + ' ceafStrategy' + k); near(s.evpi[k], A(e.evpi)[k], 1e-8, tag + ' evpi' + k); });
  });
});

test('the real-package script ran and none of its checks failed; the tampered-fixture control failed as it should', () => {
  const out = fs.readFileSync(path.join(here, '../../../../HTA/validation/pooled-multi-real-packages-output.txt'), 'utf8');
  assert.match(out, /PASS \d+ FAIL 0 SKIP \d+/); assert.match(out, /dampack/); assert.match(out, /BCEA/); assert.match(out, /NEGATIVE CONTROL expected FAIL/);
});

test('negative control: a tampered R reference fails this test\'s own comparison', () => {
  const c = fx.det[3], r = X.run(c.spec, null);
  assert.throws(() => near(r.cost[1], A(c.expected.cost)[1] * 1.001, 1e-10, 'tampered'), /vs R/);
  const f = fx.frontier.find(x => x.expected.status.includes('ED'));
  const bad = JSON.parse(JSON.stringify(f.expected)); bad.status[bad.status.indexOf('ED')] = 'ND';
  assert.throws(() => sameFrontier(X.frontier(f.names, f.cost, f.effect), bad, 'tampered'));
});

test('joint effect draws reproduce the covariance (correlated network effects), the prediction interval is wider, and a seed gives the same draws', () => {
  const s = base(), d = X.sample(s, 6000, 11, 'confidence'), m = 3;
  const mean = (k) => d.reduce((a, x) => a + x.logEffect[k], 0) / d.length, cv = (i, j) => d.reduce((a, x) => a + (x.logEffect[i] - mean(i)) * (x.logEffect[j] - mean(j)), 0) / (d.length - 1);
  // Hartung-Knapp style df = 4 inflates the variance by df/(df-2) = 2
  const infl = 4 / 2;
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) { const want = s.cov[i][j] * infl, sd = Math.sqrt(s.cov[i][i] * s.cov[j][j]) * infl * 0.2; assert.ok(Math.abs(cv(i, j) - want) < Math.max(sd, 0.004), `cov ${i},${j}: ${cv(i, j)} vs ${want}`); }
  const p = X.sample(s, 3000, 11, 'prediction'), v = (arr, k) => { const mu = arr.reduce((a, x) => a + x.logEffect[k], 0) / arr.length; return arr.reduce((a, x) => a + (x.logEffect[k] - mu) ** 2, 0) / arr.length; };
  assert.ok(v(p, 0) > v(X.sample(s, 3000, 11, 'confidence'), 0), 'prediction draws are wider');
  assert.deepEqual(X.sample(s, 20, 5, 'confidence').map(x => x.logEffect), X.sample(s, 20, 5, 'confidence').map(x => x.logEffect));
});

test('refusals: fewer than 2 or more than 8 strategies, duplicate names, a covariance that is not symmetric / not PSD / the wrong shape, bad tau2, a Gamma or Beta that cannot be drawn', () => {
  const bad = (f, re) => { const s = base(); f(s); const e = X.validate(s, true); assert.ok(e.some(x => re.test(x)), 'expected ' + re + ' got ' + e.join('|')); const r = X.run(s); assert.ok(r.errors.length > 0); };
  bad(s => { s.strategies = s.strategies.slice(0, 1); s.cov = null; }, /between 2 and 8/); bad(s => { s.strategies = Array.from({ length: 9 }, (_, i) => ({ name: 'S' + i, drug: 1, logEst: 0, se: 0.1 })); s.cov = null; }, /between 2 and 8/);
  bad(s => { s.strategies[2].name = 'A'; }, /used twice/); bad(s => { s.cov = [[0.01, 0.02, 0], [0.01, 0.01, 0], [0, 0, 0.01]]; }, /symmetric/); bad(s => { s.cov = [[0.01, 0.05, 0], [0.05, 0.01, 0], [0, 0, 0.01]]; }, /positive semi-definite/);
  bad(s => { s.cov = [[0.01, 0], [0, 0.01]]; }, /3 by 3/); bad(s => { s.cov[0][0] = -0.01; }, /positive semi-definite|symmetric/); bad(s => { s.effectExtra.tau2 = -1; }, /tau2/); bad(s => { s.strategies[1].logEst = NaN; }, /log scale/);
  bad(s => { s.uncertainty.drug = [50, 6000 * 100, 900, 2000]; }, /Gamma/); bad(s => { s.uncertainty.drug = [50, 600, 900]; }, /one standard error of the drug cost for each/); bad(s => { s.uncertainty.pEvent = 0.4; }, /too large|Beta/);
  bad(s => { s.strategies[1].drug = NaN; }, /drug cost/); bad(s => { s.effect.measure = 'SMD'; }, /HR, RR or OR/); bad(s => { s.settings.horizon = 0; }, /horizon/);
  const ok = base(); ok.cov = [[0.01, 0.01, 0.0], [0.01, 0.01, 0.0], [0, 0, 0.01]]; assert.equal(X.validate(ok).length, 0, 'a singular (perfectly correlated) but valid covariance is accepted');
});

test('PSA: reproducible by seed, nothing dropped or replaced, a non-number draw fails the whole run, probabilities add to 1, EVPI >= 0', () => {
  const s = base(), a = X.psa(s, 300, 7, [0, 30000, 100000], 'confidence'), b = X.psa(s, 300, 7, [0, 30000, 100000], 'confidence');
  assert.equal(a.errors.length, 0); assert.equal(a.n, 300); assert.deepEqual(a.ceac, b.ceac); assert.deepEqual(a.evpi, b.evpi);
  a.ceac.forEach(r => assert.ok(Math.abs(r.reduce((x, y) => x + y, 0) - 1) < 1e-12)); a.evpi.forEach(v => assert.ok(v >= 0));
  [null, false, '0', NaN].forEach(v => { assert.ok(X.run(s, { pEvent: v }).errors.length, 'pEvent ' + v); assert.ok(X.run(s, { drug: [1, 2, v, 4] }).errors.length, 'drug ' + v); assert.ok(X.run(s, { logEffect: [0, v, 0] }).errors.length, 'logEffect ' + v); });
  assert.ok(X.run(s, { logEffect: [0, 0] }).errors.length, 'wrong number of effects');
  const o = base(); o.costs.well = 8e307; o.uncertainty = {}; const r = X.psa(o, 50, 5, [0]); assert.ok(r.errors.length && !r.n, 'overflow refused');
  const d = X.run(s, { logEffect: [10, 10, 10] }); assert.ok(d.capped.some(Boolean), 'a very harmful effect is held at the most possible, not dropped');
});

test('hand-off: pairwise fields for the best strategy against the reference, every strategy in the strategies block, backward-compatible keys', () => {
  const s = base(), det = X.run(s), prob = X.psa(s, 400, 3, [0, 20000, 25000, 30000, 35000, 100000], 'confidence'), h = X.handoff(s, det, prob, {});
  for (const k of ['source', 'comparator', 'intervention', 'icer_per_qaly', 'nmb_at_20k', 'nmb_at_25k', 'nmb_at_30k', 'nmb_at_35k', 'prob_ce_20k', 'prob_ce_25k', 'prob_ce_30k', 'prob_ce_35k', 'incremental_cost', 'incremental_qaly', 'budget_impact_year1', 'model_type', 'discount_rate', 'horizon_years', 'nice_reference_case_flags']) assert.ok(k in h, k);
  assert.equal(h.comparator, 'Usual care'); assert.notEqual(h.intervention, 'Usual care'); assert.equal(h.strategies.names.length, 4); assert.equal(h.strategies.ceac.length, 6);
  const i = h.strategies.names.indexOf(h.intervention); assert.ok(Math.abs(h.incremental_cost - (prob.meanCost[i] - prob.meanCost[0])) < 1e-9);
  assert.ok(h.prob_ce_30k >= 0 && h.prob_ce_30k <= 1); assert.equal(h.model_type, 'markov_cohort_multistrategy');
});

test('with two strategies the analysis reduces to the existing pairwise model (same costs, QALYs, ICER)', () => {
  const s = base(); s.strategies = s.strategies.slice(0, 2); s.cov = [[0.01]]; s.uncertainty = {}; const r = X.run(s);
  const single = M.run({ effect: { measure: 'HR', logEst: Math.log(0.7), se: 0.1 }, baseline: s.baseline, costs: { drugInt: 6000, drugComp: 500, well: 800, prog: 4000 }, utilities: s.utilities, settings: s.settings }, null, []);
  assert.ok(Math.abs(r.cost[1] - single.intervention.cost) < 1e-9 && Math.abs(r.cost[0] - single.comparator.cost) < 1e-9 && Math.abs(r.qaly[1] - single.intervention.qaly) < 1e-12);
});

test('regressions found in review: an infinite cost per QALY is refused (not reported as null), names such as constructor and __proto__ are valid', () => {
  const s = base(); s.strategies = s.strategies.slice(0, 2); s.cov = [[0]]; s.uncertainty = {}; s.strategies[1].drug = 1e300; s.strategies[1].logEst = -1e-12; s.baseline.dBg = 0; s.costs = { well: 0, prog: 0 }; s.settings = { horizon: 1, counting: 'end', discountCosts: 0.035, discountQalys: 0.035 };
  const r = X.run(s); assert.ok(r.errors.some(x => /too large/.test(x)), 'deterministic: ' + r.errors.join('|'));
  const p = X.psa(s, 100, 5, [0, 30000]); assert.ok(p.errors.length && /too large/.test(p.errors.join()) && !p.n, 'psa: ' + p.errors.join('|'));
  const t = base(); t.strategies[0].name = 'constructor'; t.strategies[1].name = '__proto__'; t.strategies[2].name = 'toString';
  assert.equal(X.validate(t, true).length, 0); const u = base(); u.strategies[1].name = 'toString'; u.strategies[2].name = 'toString'; assert.ok(X.validate(u, true).some(x => /used twice/.test(x)));
  assert.equal(X.run(t).errors.length, 0);
});
