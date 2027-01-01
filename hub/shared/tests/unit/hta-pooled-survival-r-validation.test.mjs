// HTA pooledSurvival.js (pooled hazard ratio -> PFS/OS partitioned survival run by PartitionedSurvivalEngine) against an independent
// base-R reference (hta-pooled-survival-r-validation.R, written from the model description alone), plus checks that need no R.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadHTA, CORE, relDiff } from './_hta_load.mjs';

const { PooledSurvival: S, PooledModel: M, PartitionedSurvivalEngine: E } = loadHTA([...CORE, 'engine/pooledModel.js', 'engine/partitioned_survival.js', 'engine/pooledSurvival.js'], ['PooledSurvival', 'PooledModel', 'PartitionedSurvivalEngine']);
const here = path.dirname(fileURLToPath(import.meta.url));
const fx = JSON.parse(fs.readFileSync(path.join(here, 'hta-pooled-survival-r-validation.json'), 'utf8'));
const near = (got, want, tol, msg) => assert.ok(relDiff(got, want) <= tol || Math.abs(got - want) <= tol, `${msg}: ${got} vs R ${want}`);
const arr = (x) => [].concat(x);
const base = () => ({ effect: { measure: 'HR', logEst: Math.log(0.7), se: 0.1, tau2: 0.01 }, target: 'pfs', pfs: { dist: 'weibull', scale: 1.5, shape: 1.2 }, os: { dist: 'weibull', scale: 4, shape: 1.1 },
  costs: { drugInt: 60000, drugComp: 8000, pfs: 6000, prog: 12000, death: 4000 }, utilities: { pfs: 0.78, prog: 0.55 },
  settings: { horizon: 5, cycle: 1 / 12, counting: 'life-table', discountCosts: 0.035, discountQalys: 0.035 }, uncertainty: { drugInt: 6000, drugComp: 800, cPfs: 600, cProg: 1200, uPfs: 0.04, uProg: 0.05 } });
const cv = (c) => c.dist === 'exponential' ? { rate: c.rate } : { scale: c.scale, shape: c.shape };

test('R reference file has the agreed coverage', () => {
  assert.ok(fx.det.length >= 24); assert.equal(fx.psa.length, 4);
  const has = (f) => fx.det.some(f);
  ['life-table', 'beginning', 'end'].forEach(k => assert.ok(has(c => c.spec.settings.counting === k), k)); ['pfs', 'os'].forEach(k => assert.ok(has(c => c.spec.target === k), k));
  ['exponential', 'weibull'].forEach(k => assert.ok(has(c => c.spec.pfs.dist === k && c.spec.os.dist === k), k)); [1, 5, 10, 20].forEach(h => assert.ok(has(c => c.spec.settings.horizon === h), 'H' + h));
  assert.ok(has(c => c.spec.effect.logEst === 0)); assert.ok(has(c => c.spec.effect.logEst > 0)); assert.ok(has(c => c.spec.costs.death === 0)); assert.ok(has(c => c.spec.settings.discountCosts !== c.spec.settings.discountQalys));
  assert.ok(has(c => c.expected.sOsInt.some((v, i) => v < c.expected.sPfsInt[i] - 1e-12)), 'min rule bites in the new arm'); assert.ok(has(c => c.expected.sOsComp.some((v, i) => v < c.expected.sPfsComp[i] - 1e-12)), 'min rule bites in the comparator');
});

test('every deterministic case matches R: the four curves, state membership, costs, QALYs, life-years, state years, increments', () => {
  const eng = new E();
  fx.det.forEach((c, i) => {
    const r = S.run(c.spec, null, [30000]), e = c.expected, tag = 'case ' + (i + 1);
    assert.equal(r.errors.length, 0, tag + ' ' + r.errors.join('|'));
    const hr = Math.exp(c.spec.effect.logEst), n = Math.round(c.spec.settings.horizon / c.spec.settings.cycle), cl = c.spec.settings.cycle;
    const f = (x, h) => eng.buildSurvivalFunction(x.dist, cv(x), h), pf = (h) => f(c.spec.pfs, c.spec.target === 'pfs' ? h : 1), os = (h) => f(c.spec.os, c.spec.target === 'os' ? h : 1);
    for (let k = 0; k <= n; k++) { const t = k * cl;
      near(pf(hr)(t), arr(e.sPfsInt)[k], 1e-12, tag + ' sPfsInt' + k); near(os(hr)(t), arr(e.sOsInt)[k], 1e-12, tag + ' sOsInt' + k);
      near(pf(1)(t), arr(e.sPfsComp)[k], 1e-12, tag + ' sPfsComp' + k); near(os(1)(t), arr(e.sOsComp)[k], 1e-12, tag + ' sOsComp' + k); }
    [['Int', r.intervention], ['Comp', r.comparator]].forEach(([a, arm]) => {
      const st = e['state' + a], tr = arm.trace; assert.equal(tr.pfs.length, n + 1, tag + ' trace length');
      for (let k = 0; k <= n; k++) { near(tr.pfs[k], arr(st.pfs)[k], 1e-12, tag + ' pfs' + a + k); near(tr.progressed[k], arr(st.prog)[k], 1e-12, tag + ' prog' + a + k); near(tr.dead[k], arr(st.dead)[k], 1e-12, tag + ' dead' + a + k); }
      near(arm.cost, e['cost' + a], 1e-9, tag + ' cost' + a); near(arm.qaly, e['qaly' + a], 1e-9, tag + ' qaly' + a); near(arm.lifeYears, e['ly' + a], 1e-9, tag + ' ly' + a);
      const y = S.stateSummary(arm, c.spec).years[c.spec.settings.counting]; near(y.pfs, e['pfsYears' + a], 1e-9, tag + ' pfsYears' + a); near(y.progressed, e['progYears' + a], 1e-9, tag + ' progYears' + a); near(y.alive, e['lifeYears0' + a], 1e-9, tag + ' lifeYears0' + a);
    });
    near(r.incrementalCost, e.dC, 1e-9, tag + ' dC'); near(r.incrementalQaly, e.dQ, 1e-9, tag + ' dQ');
  });
});

test('probabilistic cases match R draw by draw and in ICER, CEAC, mean net benefit and EVPI', () => {
  fx.psa.forEach((c, i) => {
    const eng = new E(); eng.getExtrapolationInfo = () => null; const dC = [], dQ = [];
    c.draws.forEach((d, j) => { const r = S.run(c.spec, d, [], eng); assert.equal(r.errors.length, 0, 'psa ' + (i + 1) + ' draw ' + j); near(r.incrementalCost, c.dC[j], 1e-9, `psa ${i + 1} dC ${j}`); near(r.incrementalQaly, c.dQ[j], 1e-9, `psa ${i + 1} dQ ${j}`); dC.push(r.incrementalCost); dQ.push(r.incrementalQaly); });
    const sm = M.summarise(dC, dQ, arr(c.wtp)); near(sm.meanDeltaCost, c.meanDC, 1e-9, 'meanDC'); near(sm.meanDeltaQaly, c.meanDQ, 1e-9, 'meanDQ'); near(sm.icer, c.icer, 1e-9, 'icer');
    arr(c.wtp).forEach((w, k) => { near(sm.ceac[k].prob, arr(c.ceac)[k], 1e-12, 'ceac' + k); near(sm.ceac[k].meanInb, arr(c.meanInb)[k], 1e-8, 'meanInb' + k); near(sm.evpi[k].evpi, arr(c.evpi)[k], 1e-8, 'evpi' + k); });
  });
});

test('direction and what the ratio touches: PFS-only leaves OS alone, OS-only leaves PFS alone, HR above 1 harms, HR 1 gives identical arms', () => {
  const s = base(), r = S.run(s, null, []);
  assert.equal(r.incrementalLifeYears, 0, 'PFS-only: life-years unchanged'); r.intervention.trace.os.forEach((v, k) => assert.equal(v, r.comparator.trace.os[k]));
  assert.ok(r.incrementalQaly > 0, 'HR below 1 on PFS gains QALYs (time progression-free instead of progressed)');
  const o = base(); o.target = 'os'; const ro = S.run(o, null, []); assert.ok(ro.incrementalLifeYears > 0 && ro.incrementalQaly > 0, 'OS-only: more life-years');
  ro.intervention.trace.pfs.forEach((v, k) => assert.ok(v <= ro.comparator.trace.pfs[k] + 1e-15, 'PFS membership cannot rise when only OS moves'));
  const h = base(); h.effect.logEst = Math.log(1.4); assert.ok(S.run(h, null, []).incrementalQaly < 0, 'harmful ratio loses QALYs');
  const one = base(); one.effect.logEst = 0; one.costs.drugInt = one.costs.drugComp; const r1 = S.run(one, null, []); near(r1.incrementalCost, 0, 1e-9, 'dC'); near(r1.incrementalQaly, 0, 1e-12, 'dQ');
});

test('errors are returned, not thrown: RR and OR refused, bad curves, units, horizon, cycle, utilities; a stored 0.0833333333333333 is the month, not 13 cycles', () => {
  const bad = (f, re) => { const s = base(); f(s); const r = S.run(s, null, []); assert.ok(r.errors && r.errors.length, 'no error'); assert.ok(r.errors.some(x => re.test(x)), r.errors.join('|')); };
  bad(s => { s.effect.measure = 'RR'; }, /hazard ratio/); bad(s => { s.effect.measure = 'OR'; }, /hazard ratio/); bad(s => { s.target = 'both'; }, /which curve/);
  bad(s => { s.pfs = { dist: 'weibull', scale: 0, shape: 1 }; }, /scale/); bad(s => { s.os = { dist: 'exponential', rate: -1 }; }, /rate/); bad(s => { s.pfs.dist = 'gompertz'; }, /exponential or Weibull/);
  bad(s => { s.settings.horizon = 0; }, /horizon/); bad(s => { s.settings.horizon = 51; }, /horizon/); bad(s => { s.settings.horizon = 2.5; }, /horizon/); bad(s => { s.settings.cycle = 0.1; }, /cycle/);
  bad(s => { s.utilities.pfs = 1.2; }, /utility/); bad(s => { s.settings.discountCosts = 1; }, /discount/); bad(s => { s.costs.death = NaN; }, /Cost of death/); bad(s => { s.effect.se = -1; }, /standard error/);
  bad(s => { s.uncertainty.cProg = -5; }, /standard error/); bad(s => { s.uncertainty.uPfs = 0.5; }, /too large/); bad(s => { s.effect.logEst = 800; }, /too far from 1/);
  const s = base(); s.settings.cycle = 0.0833333333333333; const r = S.run(s, null, []); assert.equal(r.errors.length, 0); assert.equal(r.intervention.cycles, 60);
});

test('PSA: reproducible by seed, nothing dropped, a draw that is not a number fails the whole run, prediction wider than confidence', () => {
  const s = base(), a = S.psa(s, 300, 5, [30000], 'confidence'), b = S.psa(s, 300, 5, [30000], 'confidence'), p = S.psa(s, 300, 5, [30000], 'prediction');
  assert.equal(a.errors.length, 0); assert.equal(a.n, 300); assert.equal(a.skipped, 0); assert.equal(a.icer, b.icer); assert.notEqual(a.icer, p.icer);
  const sd = (x) => { const m = x.reduce((u, v) => u + v, 0) / x.length; return Math.sqrt(x.reduce((u, v) => u + (v - m) ** 2, 0) / x.length); };
  assert.ok(sd(p.draws.map(d => d.logEffect)) > sd(a.draws.map(d => d.logEffect)), 'prediction draws are wider');
  assert.ok(S.run(s, { cProg: NaN }, []).errors.length, 'a NaN draw reaches the result as an error, not the typed value');
  const o = base(); o.costs = { drugInt: 8e307, drugComp: -8e307, pfs: 8e307, prog: 8e307, death: 0 }; o.uncertainty = {}; o.effect.se = 0.5;
  const r = S.psa(o, 100, 5, [0]); assert.ok(r.errors.length && !r.n, 'overflow refused');
});

test('state summary and hand-off: shares at time 0 and the horizon, years under each counting rule, hand-off fields', () => {
  const s = base(), det = S.run(s, null, [20000, 30000]), ss = S.stateSummary(det.comparator, s);
  near(ss.at0.pfs, 1, 1e-15, 'all progression-free at 0'); near(ss.at0.dead, 0, 1e-15, 'none dead at 0'); near(ss.atHorizon.pfs + ss.atHorizon.progressed + ss.atHorizon.dead, 1, 1e-12, 'shares add to 1');
  const n = 60, cl = 1 / 12; let lt = 0, bg = 0, en = 0; for (let k = 0; k <= n; k++) { const v = det.comparator.trace.pfs[k] * cl; lt += (k === 0 || k === n ? 0.5 : 1) * v; bg += (k < n ? 1 : 0) * v; en += (k >= 1 ? 1 : 0) * v; }
  near(ss.years['life-table'].pfs, lt, 1e-12, 'half-cycle'); near(ss.years.beginning.pfs, bg, 1e-12, 'start'); near(ss.years.end.pfs, en, 1e-12, 'end');
  assert.ok(Math.abs(ss.years.beginning.pfs - ss.years.end.pfs) > 1e-6, 'counting rules differ');
  const prob = S.psa(s, 200, 3, [20000, 30000], 'confidence'), h = S.handoff(s, det, prob, { population: 1000 });
  assert.equal(h.model_type, 'partitioned_survival_2arm'); assert.equal(h.discount_rate, 0.035); assert.equal(h.horizon_years, 5);
  const y1 = S.firstYearCost(s); near(h.budget_impact_year1, 1000 * (y1.intervention - y1.comparator), 1e-9, 'year 1'); assert.equal(S.handoff(s, det, prob, {}).budget_impact_year1, null);
  const x = base(); x.pfs = { dist: 'weibull', scale: 6, shape: 1 }; x.os = { dist: 'weibull', scale: 2, shape: 1 }; const c = S.pfsAboveOs(x); assert.ok(c.comparator > 0 && c.newArm > 0, 'crossing curves are counted');
  assert.equal(S.pfsAboveOs(base()).comparator, 0);
});

test('exponential case agrees with the Markov path: constant hazards, same states', () => {
  // exponential PFS and OS with rate a and b: per-cycle probabilities of the 3-state chain; the partitioned model's Well share must equal exp(-a t) when OS decay is slower
  const s = base(); s.pfs = { dist: 'exponential', rate: 0.4 }; s.os = { dist: 'exponential', rate: 0.1 }; s.effect.logEst = 0; s.settings = { horizon: 5, cycle: 1, counting: 'beginning', discountCosts: 0, discountQalys: 0 };
  const r = S.run(s, null, []), tr = r.comparator.trace; for (let k = 0; k <= 5; k++) { near(tr.pfs[k], Math.exp(-0.4 * k), 1e-12, 'pfs' + k); near(tr.os[k], Math.exp(-0.1 * k), 1e-12, 'os' + k); near(tr.progressed[k], Math.exp(-0.1 * k) - Math.exp(-0.4 * k), 1e-12, 'prog' + k); }
});

test('regression (Codex review): underflow before the ratio, null/false/string effect draws, Infinity ICER, population and budget overflow, Gamma shape near 0', () => {
  // 1. S(t)^HR written as shifted parameters: baseline survival is exp(-(t/0.01)^2) = 0 at 4 months, but with HR 0.001 the new arm is exp(-0.001 (t/0.01)^2) = 0.3292
  const u = base(); u.effect.logEst = Math.log(0.001); u.pfs = { dist: 'weibull', scale: 0.01, shape: 2 }; const ru = S.run(u, null, []);
  assert.equal(ru.errors.length, 0); near(ru.intervention.trace.pfs[4], Math.exp(-0.001 * (ru.intervention.trace.time[4] / 0.01) ** 2), 1e-12, 'new-arm PFS at 4 months');
  assert.equal(ru.comparator.trace.pfs[4], 0, 'comparator PFS has genuinely fallen to 0');
  // 2. an effect draw that is not a number is an error, never HR = 1
  [null, false, '0', NaN, undefined, 'x'].forEach(v => { const r = S.run(base(), { logEffect: v }, []); assert.ok(r.errors.length > 0, 'logEffect ' + String(v) + ' must be refused, got ratio ' + r.ratio); });
  // 3. an ICER that is Infinity is an error, in the deterministic run and the PSA
  const t = base(); t.utilities = { pfs: 1e-310, prog: 0 }; t.effect.se = 0.0; t.uncertainty = {};
  assert.ok(S.run(t, null, [30000]).errors.length > 0); assert.ok(S.psa(t, 50, 5, [30000], 'confidence').errors.length > 0);
  // 4. population: whole and 0 or more, product finite; otherwise no budget is exported
  const s = base(), det = S.run(s, null, [30000]), prob = S.psa(s, 50, 5, [30000], 'confidence');
  [-1, 1.5, 1e308, NaN].forEach(p => assert.equal(S.handoff(s, det, prob, { population: p }).budget_impact_year1, null, 'population ' + p));
  assert.ok(S.handoff(s, det, prob, { population: 1000 }).budget_impact_year1 !== null);
  // 5. a Gamma standard error so large that nearly every draw is 0 is refused
  const g = base(); g.uncertainty.drugInt = 1e6; assert.ok(S.validate(g).some(m => /Gamma/.test(m)));
});
