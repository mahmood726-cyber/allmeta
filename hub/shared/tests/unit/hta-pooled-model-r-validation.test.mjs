// HTA pooledModel.js (pooled effect -> two-strategy Markov model) against base R (HTA/validation/pooled-model-reference.R),
// plus checks that need no R: a ratio of 1 changes nothing, hand-worked one-cycle totals, effect-measure directions, errors.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadHTA, CORE, relDiff } from './_hta_load.mjs';

const { PooledModel: M } = loadHTA([...CORE, 'engine/pooledModel.js'], ['PooledModel']);
const here = path.dirname(fileURLToPath(import.meta.url));
const fxPath = path.join(here, 'hta-pooled-model-r-validation.json');
const near = (got, want, tol, msg) => assert.ok(relDiff(got, want) <= tol || Math.abs(got - want) <= tol, `${msg}: ${got} vs R ${want}`);

const base = () => ({ effect: { measure: 'HR', logEst: Math.log(0.7), se: 0.1, tau2: 0.01 }, baseline: { pEvent: 0.15, dBg: 0.02, dProg: 0.2 },
  costs: { drugInt: 6000, drugComp: 500, well: 800, prog: 4000 }, utilities: { well: 0.85, prog: 0.6 },
  settings: { horizon: 20, counting: 'life-table', discountCosts: 0.035, discountQalys: 0.035 },
  uncertainty: { pEvent: 0.02, dProg: 0.03, dBg: 0.005, uWell: 0.03, uProg: 0.05, cWell: 100, cProg: 600, drugInt: 600, drugComp: 50 } });

test('effect measures act on the progression probability in the right direction', () => {
  assert.ok(Math.abs(M.applyEffect('HR', 0.15, 0.5) - (1 - Math.sqrt(0.85))) < 1e-15);   // hazard ratio scales the rate, not the probability
  assert.ok(Math.abs(M.applyEffect('RR', 0.15, 0.5) - 0.075) < 1e-15);
  assert.ok(Math.abs(M.applyEffect('OR', 0.2, 0.5) - (0.125 / 1.125)) < 1e-15);        // odds 0.25 x 0.5
  assert.ok(M.applyEffect('HR', 0.15, 0.5) > M.applyEffect('RR', 0.15, 0.5), 'the same ratio of 0.5 as HR gives a smaller drop than as RR');
  assert.equal(M.applyEffect('RR', 0.6, 3), 1);
  ['HR', 'RR', 'OR'].forEach(m => { const s = base(); s.effect.measure = m; s.effect.logEst = Math.log(0.6); const r = M.run(s);
    assert.ok(r.pEventIntervention < r.pEventComparator, m); });
});

test('a ratio of 1 and equal drug cost give identical arms; harmful effect lowers QALYs', () => {
  const s = base(); s.effect.logEst = 0; s.costs.drugInt = s.costs.drugComp;
  const r = M.run(s); near(r.incrementalCost, 0, 1e-9, 'dC'); near(r.incrementalQaly, 0, 1e-12, 'dQ');
  s.effect.logEst = Math.log(1.3); assert.ok(M.run(s).incrementalQaly < 0);
});

test('hand-worked totals: one cycle, counting "beginning", no discounting', () => {
  const s = base(); s.settings = { horizon: 1, counting: 'beginning', discountCosts: 0, discountQalys: 0 };
  const r = M.run(s);                       // only t = 0 counts: everybody is Well
  near(r.intervention.cost, 800 + 6000, 1e-12, 'cost int'); near(r.comparator.cost, 800 + 500, 1e-12, 'cost comp');
  near(r.intervention.qaly, 0.85, 1e-12, 'qaly');
  s.settings.counting = 'end';              // only t = 1 counts: Well = 1 - p - dBg, Prog = p
  const e = M.run(s), p1 = 1 - Math.pow(0.85, 0.7);
  near(e.intervention.qaly, (1 - p1 - 0.02) * 0.85 + p1 * 0.6, 1e-12, 'qaly end');
});

test('quantiles and the standard error backed out of an interval (values from R qt / qnorm)', () => {
  near(M.qt(0.975, Infinity), 1.959963984540054, 1e-12, 'qnorm');
  near(M.qt(0.975, 4), 2.776445105197793, 1e-11, 'qt 4'); near(M.qt(0.975, 12), 2.178812829667228, 1e-11, 'qt 12'); near(M.qt(0.975, 1), 12.706204736174694, 1e-10, 'qt 1');
  near(M.seFromInterval(0.5, 0.98, 8, 'z'), (Math.log(0.98) - Math.log(0.5)) / (2 * 1.959963984540054), 1e-12, 'wald');
  near(M.seFromInterval(0.5, 0.98, 8, 'hk'), (Math.log(0.98) - Math.log(0.5)) / (2 * 2.364624251592368), 1e-11, 'hk, 7 df');
  assert.throws(() => M.seFromInterval(0.9, 0.8, 5, 'z'));
});

test('errors are returned, not thrown, and nothing is invented', () => {
  const s = base(); s.effect.measure = 'SMD'; assert.ok(M.run(s).errors.length);
  const t = base(); t.baseline.pEvent = 0.99; assert.ok(M.run(t).errors.length, 'progression + background death > 1');
  const u = base(); u.settings.horizon = 2.5; assert.ok(M.run(u).errors.length);
  const y = base(); y.uncertainty.uWell = 0.5; assert.match(M.run(y).errors.join(' '), /utility when Well is too large/);   // was held fixed in silence
  const z = base(); z.utilities.well = 85; assert.ok(M.run(z).errors.length, 'a utility of 85');
  const v = base(); v.effect.se = -1; assert.ok(M.validate(v).length);
});

test('PSA is reproducible by seed; a prediction interval is wider than the confidence interval for the effect', () => {
  const s = base(), w = [0, 20000, 30000, 50000];
  const a = M.psa(s, 500, 7, w), b = M.psa(s, 500, 7, w);
  assert.deepEqual(a.ceac, b.ceac);
  const sd = x => { const m = x.reduce((p, c) => p + c, 0) / x.length; return Math.sqrt(x.reduce((p, c) => p + (c - m) ** 2, 0) / (x.length - 1)); };
  const lo = M.sample(s, 4000, 3, 'mean').map(d => d.logEffect), hi = M.sample(s, 4000, 3, 'prediction').map(d => d.logEffect);
  assert.ok(sd(hi) > sd(lo) * 1.2, 'prediction sd ' + sd(hi) + ' vs ' + sd(lo));
  a.evpi.forEach(x => assert.ok(x.evpi >= -1e-9));
  assert.equal(a.evpi[0].evpi, 0);          // at a willingness to pay of 0 the answer is "do not adopt", with no doubt
});

test('hand-off to the Evidence to Decision page has the agreed fields', () => {
  const s = base(), det = M.run(s, null, [20000, 30000]), prob = M.psa(s, 300, 1, [20000, 30000]);
  const h = M.handoff(s, det, prob, { population: 1000 });
  ['source', 'comparator', 'intervention', 'icer_per_qaly', 'nmb_at_20k', 'nmb_at_30k', 'prob_ce_20k', 'prob_ce_30k', 'incremental_cost', 'incremental_qaly', 'budget_impact_year1', 'model_type', 'discount_rate', 'horizon_years', 'nice_reference_case_flags']
    .forEach(k => assert.ok(k in h, k));
  assert.equal(h.source, 'hta'); near(h.budget_impact_year1, 1000 * (det.intervention.year1Cost - det.comparator.year1Cost), 1e-12, 'budget');
  assert.equal(M.handoff(s, det, prob, {}).budget_impact_year1, null);
});

// ---- inputs the model must refuse or handle at the boundary (second review of the model, 2026-12-31) ----
test('an odds ratio at a baseline risk of 1 stays a probability; a ratio never gives NaN without an error', () => {
  assert.equal(M.applyEffect('OR', 1, 0.7), 1); assert.equal(M.applyEffect('OR', 0, 0.7), 0);
  const s = base(); s.effect.measure = 'OR'; s.baseline = { pEvent: 1, dBg: 0, dProg: 0.2 }; s.uncertainty = {};
  const r = M.run(s); assert.ok(r.errors.length === 0 && Number.isFinite(r.incrementalQaly), 'p0 = 1, OR 0.7');
  assert.ok(Math.abs(M.applyEffect('OR', 0.2, 0.5) - 0.125 / 1.125) < 1e-15);
});
test('an impossible standard error or tau2 is refused, not turned into certainty', () => {
  const a = base(); a.uncertainty.pEvent = 0.4; assert.ok(M.validate(a).length, 'SE 0.4 on a risk of 0.15 (variance above p(1-p))');
  const b = base(); b.effect.tau2 = -0.02; assert.ok(M.validate(b).some(e => /tau2/.test(e)));
  const c = base(); c.uncertainty.cProg = -5; assert.ok(M.validate(c).length, 'negative SE');
  const d = base(); d.costs.drugComp = 0; d.uncertainty.drugComp = 50; assert.ok(M.validate(d).length, 'zero mean with a standard error');
});
test('a probabilistic run with nothing to summarise returns an error, not NaN', () => {
  const r = M.psa(base(), 0, 1, [20000]); assert.ok(r.errors.length > 0, JSON.stringify(r));
});

// ---- against R: the fixture is committed, so a missing or empty one is a failure, never a skip ----
const haveFx = fs.existsSync(fxPath);
test('R reference file is present and has the agreed coverage', () => {
  assert.ok(haveFx, 'hta-pooled-model-r-validation.json is missing (run HTA/validation/pooled-model-reference.R on a machine with R)');
  const f = JSON.parse(fs.readFileSync(fxPath, 'utf8'));
  assert.equal(f.det.length, 10); assert.equal(f.psa.length, 3);
  f.det.forEach((c, i) => { assert.equal(c.expected.traceInt.length, c.spec.settings.horizon + 1, 'det ' + (i + 1) + ' trace rows'); c.expected.traceInt.forEach(r => assert.equal(r.length, 3)); });
  f.psa.forEach((q, i) => { const n = q.draws.length; assert.ok(n >= 100, 'psa ' + (i + 1) + ' draws'); assert.equal(q.dC.length, n); assert.equal(q.dQ.length, n);
    assert.ok(q.wtp.length >= 5); assert.equal(q.ceac.length, q.wtp.length); assert.equal(q.evpi.length, q.wtp.length); assert.equal(q.meanInb.length, q.wtp.length); });
});
if (haveFx) {
  const fx = JSON.parse(fs.readFileSync(fxPath, 'utf8'));
  test('deterministic cases match R: totals, increments, probability, trace', () => {
    fx.det.forEach((c, i) => { const r = M.run(c.spec), e = c.expected, tag = 'case ' + (i + 1);
      near(r.intervention.cost, e.costInt, 1e-12, tag + ' cost int'); near(r.comparator.cost, e.costComp, 1e-12, tag + ' cost comp');
      near(r.intervention.qaly, e.qalyInt, 1e-12, tag + ' qaly int'); near(r.comparator.qaly, e.qalyComp, 1e-12, tag + ' qaly comp');
      near(r.pEventIntervention, e.pInt, 1e-13, tag + ' p'); near(r.intervention.year1Cost, e.year1Int, 1e-12, tag + ' year 1');
      e.traceInt.forEach((row, t) => row.forEach((v, k) => near(r.intervention.trace[t][k], v, 1e-12, tag + ' trace ' + t + ',' + k)));
    });
  });
  test('probabilistic cases match R draw by draw and in ICER, CEAC and EVPI', () => {
    fx.psa.forEach((q, i) => { const s = q.spec, tag = 'psa ' + (i + 1), dC = [], dQ = [];
      q.draws.forEach((d, j) => { const r = M.run(s, d, []); near(r.incrementalCost, q.dC[j], 1e-11, tag + ' dC ' + j); near(r.incrementalQaly, q.dQ[j], 1e-12, tag + ' dQ ' + j); dC.push(r.incrementalCost); dQ.push(r.incrementalQaly); });
      const sm = M.summarise(dC, dQ, q.wtp);
      near(sm.icer, q.icer, 1e-11, tag + ' ICER');
      sm.ceac.forEach((c, k) => { near(c.prob, q.ceac[k], 1e-12, tag + ' ceac ' + q.wtp[k]); near(c.meanInb, q.meanInb[k], 1e-10, tag + ' mean INB ' + q.wtp[k]); near(sm.evpi[k].evpi, q.evpi[k], 1e-9, tag + ' EVPI ' + q.wtp[k]); });
    });
  });
}

test('Hartung-Knapp interval: the probabilistic draws span the interval they came from (t draws, not normal)', () => {
  // 3 studies, pooled HR 0.6708 with a Hartung-Knapp 95% interval 0.50 to 0.90 (t with 2 df = 4.3027).
  const s = base(); s.uncertainty = {}; s.effect.logEst = Math.log(Math.sqrt(0.45));
  s.effect.se = M.seFromInterval(0.5, 0.9, 3, 'hk', 0.95); s.effect.df = 2;
  const n = 40000, le = M.sample(s, n, 7).map(d => d.logEffect).sort((a, b) => a - b);
  const lo = Math.exp(le[Math.floor(0.025 * n)]), hi = Math.exp(le[Math.floor(0.975 * n)]);
  assert.ok(Math.abs(lo - 0.5) < 0.02 && Math.abs(hi - 0.9) < 0.03, `draws span ${lo} to ${hi}, the interval is 0.5 to 0.9`);
  // a Wald interval keeps its normal draws
  s.effect.se = M.seFromInterval(0.5, 0.9, 3, 'z', 0.95); s.effect.df = null;
  const lz = M.sample(s, n, 7).map(d => d.logEffect).sort((a, b) => a - b);
  assert.ok(Math.abs(Math.exp(lz[Math.floor(0.025 * n)]) - 0.5) < 0.01 && Math.abs(Math.exp(lz[Math.floor(0.975 * n)]) - 0.9) < 0.015);
});
test('few studies: harmful draws are held at the highest possible risk, not dropped, and no draw gives a non-number', () => {
  // 2 studies: t with 1 degree of freedom, whose far tail overflows exp(). Dropping those draws would flatter the new treatment.
  ['HR', 'RR', 'OR'].forEach(meas => {
    const s = base(); s.uncertainty = {}; s.effect = { measure: meas, logEst: Math.log(0.05 * 12) / 2, se: M.seFromInterval(0.05, 12, 2, 'hk', 0.95), tau2: 0, df: 1 };
    const r = M.psa(s, 40000, 7, [20000]);
    assert.equal(r.skipped, 0, meas); assert.equal(r.n, 40000); assert.ok(r.capped > 0, meas + ' capped');
    assert.ok(Number.isFinite(r.meanDeltaCost) && Number.isFinite(r.meanDeltaQaly), meas + ' finite');
    const worst = M.run(s, { logEffect: 800 }); assert.ok(Math.abs(worst.pEventIntervention - 0.98) < 1e-12 && worst.capped, meas + ' worst');
  });
  const s = base(); s.effect.measure = 'RR'; s.effect.logEst = Math.log(20);
  assert.ok(M.run(s).errors.length, 'the point estimate itself is still refused');
});
