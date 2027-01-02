// HTA pooledBudget.js (yearly cost trace of the Markov path -> BudgetImpactEngine) against an independent base-R reference
// (hta-pooled-budget-r-validation.R), plus checks that need no R.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadHTA, CORE, relDiff } from './_hta_load.mjs';

const { PooledBudget: B, PooledModel: M } = loadHTA([...CORE, 'engine/pooledModel.js', 'engine/budgetImpact.js', 'engine/pooledBudget.js'], ['PooledBudget', 'PooledModel']);
const here = path.dirname(fileURLToPath(import.meta.url));
const fx = JSON.parse(fs.readFileSync(path.join(here, 'hta-pooled-budget-r-validation.json'), 'utf8'));
const close = (got, want, msg) => assert.ok(relDiff(got, want) <= 1e-9 || Math.abs(got - want) <= 1e-7, `${msg}: ${got} vs R ${want}`);
const arr = (got, want, msg) => { assert.equal(got.length, want.length, msg + ' length'); got.forEach((g, i) => close(g, want[i], `${msg}[${i}]`)); };
const asArray = (x) => Array.from(x);   // arrays made inside the vm context do not compare equal to outside ones
const spec = () => ({ effect: { measure: 'HR', logEst: Math.log(0.7), se: 0.1 }, baseline: { pEvent: 0.15, dBg: 0.02, dProg: 0.2 },
  costs: { drugInt: 6000, drugComp: 500, well: 800, prog: 4000 }, utilities: { well: 0.85, prog: 0.6 }, settings: { horizon: 5, counting: 'beginning', discountCosts: 0.035, discountQalys: 0.035 } });
const bud = () => ({ eligible: 1000, mode: 'new', uptake: [0.2, 0.4, 0.6, 0.7, 0.8], years: 5, discountRate: 0 });

test('R reference file has the agreed coverage', () => {
  assert.ok(fx.cases.length >= 28);
  const has = (f) => fx.cases.some(f);
  ['beginning', 'end', 'life-table'].forEach(k => assert.ok(has(c => c.spec.settings.counting === k), k));
  ['HR', 'RR', 'OR'].forEach(k => assert.ok(has(c => c.spec.effect.measure === k), k)); ['new', 'one'].forEach(k => assert.ok(has(c => c.budget.mode === k), k));
  assert.ok(has(c => c.budget.uptake.every(u => u === 0)), 'zero uptake'); assert.ok(has(c => c.expected.incremental.some(v => v < 0)), 'a negative budget impact'); assert.ok(has(c => c.budget.years === 1));
  assert.ok(has(c => c.budget.years < c.spec.settings.horizon)); assert.ok(has(c => c.budget.discountRate > 0)); assert.ok(has(c => c.budget.discountRate === 0)); assert.ok(has(c => c.budget.uptake[0] === 1));
});

test('every case matches R: yearly costs, cohort budgets with and without, increments, totals, peak year, patient-years, year 1', () => {
  let n = 0;
  fx.cases.forEach((c, i) => {
    const r = B.run(c.spec, c.budget), e = c.expected, tag = 'case ' + (i + 1);
    assert.equal(r.errors.length, 0, tag + ' ' + r.errors.join('|'));
    arr(r.yearlyCostInt, [].concat(e.yearlyCostInt), tag + ' yearlyCostInt'); arr(r.yearlyCostComp, [].concat(e.yearlyCostComp), tag + ' yearlyCostComp');
    arr(r.patientsStarted, [].concat(e.patientsStarted), tag + ' patientsStarted'); arr(r.rows.map(y => y.patientsOnNew), [].concat(e.patientsOnNew), tag + ' patientsOnNew');
    arr(r.rows.map(y => y.without), [].concat(e.worldWithout), tag + ' without'); arr(r.rows.map(y => y.withNew), [].concat(e.worldWith), tag + ' with');
    arr(r.rows.map(y => y.incremental), [].concat(e.incremental), tag + ' incremental'); arr(r.rows.map(y => y.discounted), [].concat(e.discounted), tag + ' discounted');
    close(r.total, e.total, tag + ' total'); close(r.totalDiscounted, e.totalDiscounted, tag + ' discounted total'); close(r.year1, e.year1, tag + ' year1'); close(r.year1At100, e.year1At100, tag + ' year1At100');
    assert.equal(r.peakYear, e.peakYear, tag + ' peakYear'); assert.equal(r.patientYears, e.patientYears, tag + ' patient-years'); n++;
  });
  assert.equal(n, fx.cases.length);
});

test('hand calculation: a patient starting in year 2 is in model year 1 in year 2; rounding half up; year 1 at 100% uptake', () => {
  const s = spec(); s.baseline.pEvent = 0.3; s.baseline.dBg = 0.05; const m = M.run(s, null, []);
  // beginning counting: model year k costs the states at the start of it
  const yi = m.intervention.trace.slice(0, 5).map(x => x[0] * 6800 + x[1] * 4000), yc = m.comparator.trace.slice(0, 5).map(x => x[0] * 1300 + x[1] * 4000);
  const b = { eligible: 25, mode: 'new', uptake: [0.1, 0.5, 1], years: 3, discountRate: 0 }, r = B.run(s, b), pat = [3, 13, 25];
  assert.deepEqual(asArray(r.patientsStarted), pat);   // 2.5 -> 3, 12.5 -> 13 (half up)
  // calendar year 3: cohort 1 in model year 3, cohort 2 in model year 2, cohort 3 in model year 1
  const inc3 = pat[0] * (yi[2] - yc[2]) + pat[1] * (yi[1] - yc[1]) + pat[2] * (yi[0] - yc[0]);
  close(r.rows[2].incremental, inc3, 'year 3 increment'); close(r.rows[0].incremental, pat[0] * (yi[0] - yc[0]), 'year 1 increment');
  const flat = (pat[0] + pat[1] + pat[2]) * (yi[2] - yc[2]); assert.ok(Math.abs(inc3 - flat) > 100, 'the old flat version would differ');
  close(r.rows[2].without, 25 * yc[2] + 25 * yc[1] + 25 * yc[0], 'budget without = every starter at their own model year');
  // one group followed: only cohort 1, at model years 1, 2, 3
  const o = B.run(s, { eligible: 25, mode: 'one', uptake: [0.5, 0.9, 0.9], years: 3, discountRate: 0 }); close(o.rows[2].incremental, 13 * (yi[2] - yc[2]), 'one group, year 3'); assert.deepEqual(asArray(o.patientsStarted), [13, 0, 0].map((v, i) => i === 0 ? 13 : 0));
  // year 1 at 100% uptake is the hand-off figure
  const full = B.run(s, { eligible: 25, mode: 'new', uptake: [1], years: 1, discountRate: 0 }); close(full.year1, 25 * (yi[0] - yc[0]), 'year 1 at 100%'); close(full.year1, full.year1At100, 'year1 = year1At100 at 100% uptake');
  // discount from year 2, year 1 not discounted
  const d = B.run(s, { ...b, discountRate: 0.05 }); close(d.totalDiscounted, r.rows[0].incremental + r.rows[1].incremental / 1.05 + r.rows[2].incremental / 1.05 ** 2, 'discounted total');
});

test('the yearly costs add up to the model cost, and a budget horizon below the model horizon uses only those years', () => {
  const s = spec(); s.settings.horizon = 10; s.settings.discountCosts = 0;
  const all = B.run(s, { eligible: 100, mode: 'one', uptake: Array(10).fill(1), years: 10, discountRate: 0 }), m = M.run(s, null, []);
  close(all.yearlyCostInt.reduce((a, b) => a + b, 0), m.intervention.cost, 'sum of yearly = model cost');
  const three = B.run(s, { eligible: 100, mode: 'one', uptake: [1, 1, 1], years: 3, discountRate: 0 }); assert.equal(three.rows.length, 3);
  // one group at 100% uptake followed for 10 years: the budget over all years is the whole model cost difference times the group
  close(all.total, 100 * (m.intervention.cost - m.comparator.cost), 'a followed group at 100% costs the model difference');
});

test('refusals: uptake out of range or the wrong length, horizon longer than the model, fractional or bad eligible number, mode, bad discount rate; errors, not throws', () => {
  const bad = (f, re) => { const b = bud(), s = spec(); f(b, s); const r = B.run(s, b); assert.ok(r.errors.length, 'no error'); assert.ok(r.errors.some(x => re.test(x)), r.errors.join('|')); assert.ok(r.total === undefined); };
  bad(b => { b.uptake = [0.2, 0.4, 1.2, 0.7, 0.8]; }, /0 to 1/); bad(b => { b.uptake = [0.2, 0.4]; }, /one uptake value for each/); bad(b => { b.uptake = []; }, /uptake/);
  bad(b => { b.uptake = [0.2, NaN, 0.6, 0.7, 0.8]; }, /0 to 1/); bad(b => { b.years = 6; b.uptake = Array(6).fill(0.5); }, /longer than the model horizon/);
  bad(b => { b.years = 0; b.uptake = []; }, /whole number/); bad(b => { b.eligible = -3; }, /eligible/); bad(b => { b.eligible = NaN; }, /eligible/); bad(b => { b.eligible = 2.5; }, /whole number/);
  bad(b => { b.mode = 'both'; }, /new patients each year or one group/); bad(b => { b.discountRate = -0.1; }, /discount/); bad(b => { b.discountRate = 2; }, /discount/); bad(b => { b.years = 2.5; }, /whole number/);
  bad((b, s) => { s.effect.measure = 'SMD'; }, /HR, RR or OR/);
  const huge = B.run(spec(), { eligible: 1e300, mode: 'new', uptake: [1, 1, 1, 1, 1], years: 5, discountRate: 0 }); assert.ok(huge.errors.length, 'overflow refused, not summarised');
  const nan = spec(); nan.costs.well = Number.MAX_VALUE; const rn = B.run(nan, bud()); assert.ok(rn.errors.length, 'overflowing model cost is returned as an error');
});

test('hand-off: the first-year budget is the budget-impact year 1 with the typed uptake; the typed uptake is exported as typed; the basis is named', () => {
  const s = spec(), det = M.run(s, null, [20000, 30000]), prob = M.psa(s, 200, 11, [20000, 30000], 'confidence');
  const h = M.handoff(s, det, prob, { population: 1000 });
  const r = B.run(s, { ...bud(), uptake: [1, 0.5, 0.5, 0.5, 0.5] }); B.applyToHandoff(h, r);
  close(h.budget_impact_year1, r.year1, 'year1'); close(h.budget_impact_year1, r.year1At100, 'at 100% uptake in year 1 it is the year-1-at-100% figure');
  assert.equal(h.budget_impact.eligible_basis, 'new_patients_each_year'); assert.deepEqual(asArray(h.budget_impact.uptake_of_starters), [1, 0.5, 0.5, 0.5, 0.5]); assert.equal(h.budget_impact.discount_rate, 0);
  assert.ok(h.nice_reference_case_flags.includes('budget_impact_cohort_timing')); assert.equal(h.budget_impact.net_by_year.length, 5); close(h.budget_impact.net_total, r.total, 'total');
  const h2 = M.handoff(s, det, prob, { population: 1000 }), before = h2.budget_impact_year1; B.applyToHandoff(h2, { errors: ['x'] }); assert.equal(h2.budget_impact_year1, before); assert.equal(h2.budget_impact, undefined);
});

test('regression (Codex review): totals that overflow are refused, not returned as Infinity; a negative cost the budget engine rejects is an error', () => {
  const s = spec(); s.baseline = { pEvent: 0, dBg: 0, dProg: 0 }; s.costs = { drugInt: 1e304, drugComp: 0, well: 0, prog: 0 }; s.settings.horizon = 10;
  // every yearly row is finite (about 1e307) but the ten calendar years add up past the largest double
  const r = B.run(s, { eligible: 1000, mode: 'new', uptake: Array(10).fill(1), years: 10, discountRate: 0 });
  assert.ok(r.errors.length > 0, 'an Infinity total must be an error, got total=' + r.total);
  const s2 = spec(); s2.costs = { drugInt: -100, drugComp: 0, well: 0, prog: 0 }; const r2 = B.run(s2, { eligible: 25, mode: 'new', uptake: [1], years: 1, discountRate: 0 }); assert.ok(r2.errors.length, 'negative cost is refused, with a message');
});
