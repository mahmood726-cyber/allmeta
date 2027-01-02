// HTA pooledBudget.js probabilistic layer against an independent base-R reference (hta-pooled-budget-psa-r-validation.R, written from the
// description alone; it also supplies the draws, so no random number generator has to agree), plus checks that need no R: the samplers'
// moments and dependence, refusals, determinism, the hand-off.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadHTA, CORE, relDiff } from './_hta_load.mjs';

const { PooledBudget: B, PooledModel: M } = loadHTA([...CORE, 'engine/pooledModel.js', 'engine/budgetImpact.js', 'engine/pooledBudget.js'], ['PooledBudget', 'PooledModel']);
const here = path.dirname(fileURLToPath(import.meta.url));
const fx = JSON.parse(fs.readFileSync(path.join(here, 'hta-pooled-budget-psa-r-validation.json'), 'utf8'));
const close = (got, want, tol, msg) => assert.ok(relDiff(got, want) <= tol || Math.abs(got - want) <= tol, `${msg}: ${got} vs R ${want}`);
const A = (x) => Array.from([].concat(x));
const spec = () => ({ effect: { measure: 'HR', logEst: Math.log(0.7), se: 0.1 }, baseline: { pEvent: 0.15, dBg: 0.02, dProg: 0.2 }, costs: { drugInt: 6000, drugComp: 500, well: 800, prog: 4000 }, utilities: { well: 0.85, prog: 0.6 },
  settings: { horizon: 10, counting: 'beginning', discountCosts: 0.035, discountQalys: 0.035 }, uncertainty: { pEvent: 0.03, uWell: 0.03, cProg: 800, drugInt: 600 } });
const bud = () => ({ eligible: 1000, mode: 'new', uptake: [0.2, 0.4, 0.6, 0.7, 0.8], years: 5, discountRate: 0.035 });
const unc = () => ({ uptakeSe: 0.05, uptakeCorrelation: 'independent', eligibleSe: 100 });

test('R reference file has the agreed coverage', () => {
  assert.equal(fx.cases.length, 16); const has = (f) => fx.cases.some(f);
  fx.cases.forEach(c => assert.equal(c.draws.length, 300));
  ['new', 'one'].forEach(m => assert.ok(has(c => c.budget.mode === m), m)); [1, 3, 5, 10].forEach(y => assert.ok(has(c => c.budget.years === y), 'years ' + y));
  ['beginning', 'end', 'life-table'].forEach(k => assert.ok(has(c => c.spec.settings.counting === k), k)); ['HR', 'RR', 'OR'].forEach(k => assert.ok(has(c => c.spec.effect.measure === k), k));
  ['independent', 'shared'].forEach(k => assert.ok(has(c => c.budget.uptakeCorrelation === k), k)); assert.ok(has(c => c.budget.uptakeSe === 0) && has(c => c.budget.eligibleSe === 0));
  assert.ok(has(c => c.expected.summary.years.some(y => y.probNegative > 0 && y.probNegative < 1)), 'a case with negative and positive budgets');
  assert.ok(has(c => c.budget.uptake[0] === 1), 'uptake 1 in year 1');
});

test('every case: per-draw budgets (by year, world without / with, total, discounted total, year 1) match R', () => {
  fx.cases.forEach((c, ci) => {
    const b = c.budget; c.draws.forEach((d, i) => {
      const r = B.run(c.spec, { eligible: d.eligible, mode: b.mode, uptake: A(d.uptake), years: b.years, discountRate: b.discountRate }, d), e = c.expected.perDraw, tag = `case ${ci + 1} draw ${i}`;
      assert.equal(r.errors.length, 0, tag + ' ' + r.errors.join('|'));
      r.rows.forEach((row, y) => { close(row.incremental, A(e.incremental[i])[y], 1e-9, tag + ' incremental' + y); close(row.without, A(e.worldWithout[i])[y], 1e-9, tag + ' without' + y); close(row.withNew, A(e.worldWith[i])[y], 1e-9, tag + ' with' + y); });
      close(r.total, e.total[i], 1e-9, tag + ' total'); close(r.totalDiscounted, e.totalDiscounted[i], 1e-9, tag + ' totalDiscounted'); close(r.year1, e.year1[i], 1e-9, tag + ' year1');
    });
  });
});

test('every case: means, 2.5/50/97.5% quantiles (R type 7), probability negative, exceedance and modal peak year match R', () => {
  fx.cases.forEach((c, ci) => {
    const per = { incremental: [], worldWithout: [], worldWith: [], total: [], totalDiscounted: [], year1: [] };
    c.draws.forEach((d, i) => { per.incremental.push(A(c.expected.perDraw.incremental[i])); per.total.push(c.expected.perDraw.total[i]); per.totalDiscounted.push(c.expected.perDraw.totalDiscounted[i]); });
    // through the engine's own per-draw results, not the R per-draw numbers, so that both steps are checked
    const mine = c.draws.map(d => B.run(c.spec, { eligible: d.eligible, mode: c.budget.mode, uptake: A(d.uptake), years: c.budget.years, discountRate: c.budget.discountRate }, d));
    const own = { incremental: mine.map(r => r.rows.map(x => x.incremental)), total: mine.map(r => r.total), totalDiscounted: mine.map(r => r.totalDiscounted) };
    const s = B.summariseDraws(own, c.budget.threshold), e = c.expected.summary, tag = 'case ' + (ci + 1);
    e.years.forEach((y, k) => { ['mean', 'q025', 'q50', 'q975', 'probNegative'].forEach(f => close(s.years[k][f], y[f], 1e-8, `${tag} year ${k + 1} ${f}`)); });
    ['total', 'totalDiscounted'].forEach(key => ['mean', 'q025', 'q50', 'q975'].forEach(f => close(s[key][f], e[key][f], 1e-8, `${tag} ${key} ${f}`)));
    close(s.pExceed, e.pExceed, 1e-12, tag + ' pExceed'); assert.equal(s.peakYearMode, e.peakYearMode, tag + ' peakYearMode');
  });
});

test('negative control: a tampered R number is caught by the same comparison', () => {
  const c = fx.cases[1], d = c.draws[0], r = B.run(c.spec, { eligible: d.eligible, mode: c.budget.mode, uptake: A(d.uptake), years: c.budget.years, discountRate: c.budget.discountRate }, d);
  assert.throws(() => close(r.total, c.expected.perDraw.total[0] * 1.0001, 1e-9, 'tampered'), /vs R/);
  assert.throws(() => close(B.summariseDraws({ incremental: c.expected.perDraw.incremental.map(A), total: c.expected.perDraw.total, totalDiscounted: c.expected.perDraw.totalDiscounted }, 0).total.q50, c.expected.summary.total.q50 + 1, 1e-8, 'tampered'), /vs R/);
});

test('R package script (quantile type 7, Beta/Gamma moment parameterisation, strict exceedance) ran with none failing, and its negative control failed as it should', () => {
  const out = fs.readFileSync(path.join(here, '../../../../HTA/validation/pooled-budget-psa-packages-output.txt'), 'utf8');
  const lines = out.split('\n').filter(l => l.trim() !== '');
  assert.ok(lines.length >= 8, 'the script printed its checks'); assert.ok(!lines.some(l => /^FAIL/.test(l)), 'no check failed'); assert.ok(lines.some(l => /^PASS: stats::quantile\(type=7\)/.test(l))); assert.ok(lines.some(l => /^PASS: negative control .* returned FAIL as required/.test(l)), 'the tampered control failed as it should'); assert.ok(/^PASS: overall/.test(lines[lines.length - 1]));
});

test('Beta quantile (incomplete beta by continued fraction + bisection) agrees with R qbeta', () => {
  // values from R 4.6: qbeta(0.3,2.5,4), qbeta(0.975,0.3,0.6), qbeta(0.5,30,70), qbeta(1e-6,1.2,5.5), qbeta(0.999,8,0.4)
  close(B.betaQuantile(0.3, 2.5, 4), 0.274034246901, 1e-10, 'q1'); close(B.betaQuantile(0.975, 0.3, 0.6), 0.990190370208849, 1e-10, 'q2'); close(B.betaQuantile(0.5, 30, 70), 0.298661974308696, 1e-10, 'q3');
  close(B.betaQuantile(1e-6, 1.2, 5.5), 1.93710655332428e-06, 1e-8, 'q4'); close(B.betaQuantile(0.999, 8, 0.4), 0.999999996956414, 1e-8, 'q5');
  assert.equal(B.betaQuantile(0, 2, 3), 0); assert.equal(B.betaQuantile(1, 2, 3), 1);
  for (let x = 0.05; x < 1; x += 0.1) close(B.incBeta(B.betaQuantile(x, 3.3, 1.7), 3.3, 1.7), x, 1e-12, 'round trip');
});

test('samplers: uptake has the typed mean and SD, the shared option moves the years together, the fixed options stay fixed, eligible is a whole number with the typed mean', () => {
  const s = spec(), b = bud(), n = 6000, ind = B.sampleBudget(s, b, { uptakeSe: 0.05, uptakeCorrelation: 'independent', eligibleSe: 100 }, n, 9, 'confidence'), sh = B.sampleBudget(s, b, { uptakeSe: 0.05, uptakeCorrelation: 'shared', eligibleSe: 100 }, n, 9, 'confidence');
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length, sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
  const corr = (x, y) => { const mx = mean(x), my = mean(y); return x.reduce((t, v, i) => t + (v - mx) * (y[i] - my), 0) / ((x.length - 1) * sd(x) * sd(y)); };
  for (const set of [ind, sh]) for (let y = 0; y < 5; y++) { const col = set.map(d => d.uptake[y]); assert.ok(Math.abs(mean(col) - b.uptake[y]) < 0.004, 'mean year ' + y); assert.ok(Math.abs(sd(col) - 0.05) < 0.004, 'sd year ' + y); assert.ok(col.every(v => v > 0 && v < 1)); }
  assert.ok(Math.abs(corr(ind.map(d => d.uptake[0]), ind.map(d => d.uptake[3]))) < 0.05, 'independent years are not correlated');
  assert.ok(corr(sh.map(d => d.uptake[0]), sh.map(d => d.uptake[3])) > 0.97, 'shared years move together');
  const el = ind.map(d => d.eligible); assert.ok(el.every(v => Number.isInteger(v) && v >= 1)); assert.ok(Math.abs(mean(el) - 1000) < 5, 'eligible mean'); assert.ok(Math.abs(sd(el) - 100) < 5, 'eligible sd');
  const fixed = B.sampleBudget(s, b, { uptakeSe: 0, uptakeCorrelation: 'independent', eligibleSe: 0 }, 50, 9, 'confidence'); assert.ok(fixed.every(d => d.eligible === 1000 && d.uptake.every((v, i) => v === b.uptake[i])));
  const edge = bud(); edge.uptake = [1, 0, 0.5, 0.5, 0.5]; const e2 = B.sampleBudget(s, edge, unc(), 200, 3, 'confidence'); assert.ok(e2.every(d => d.uptake[0] === 1 && d.uptake[1] === 0), 'uptake 0 and 1 stay fixed');
  assert.deepEqual(B.sampleBudget(s, b, unc(), 20, 4, 'confidence').map(d => d.uptake), B.sampleBudget(s, b, unc(), 20, 4, 'confidence').map(d => d.uptake));
});

test('refusals: uncertainty that cannot be drawn, a prediction run with no tau2, a draw count outside the limits; nothing is clamped', () => {
  const s = spec(), b = bud();
  const bad = (u, re, sp, bb) => { const r = B.psa(sp || s, bb || b, Object.assign(unc(), u), 100, 5, 'confidence'); assert.ok(r.errors.length && re.test(r.errors.join('|')) && !r.summary, 'expected ' + re + ' got ' + r.errors.join('|')); };
  bad({ uptakeSe: 0.45 }, /too large for the uptake/); bad({ uptakeSe: -0.1 }, /must be a number/); bad({ uptakeSe: NaN }, /must be a number/); bad({ uptakeSe: 0.6 }, /must be a number/); bad({ uptakeCorrelation: 'maybe' }, /independently or together/);
  bad({ eligibleSe: -1 }, /at least 0/); bad({ eligibleSe: 5000 }, /too large, or so small/); bad({ eligibleSe: 10 }, /cannot vary when it is 0/, s, Object.assign(bud(), { eligible: 0 }));
  assert.ok(B.psa(s, b, unc(), 1, 5).errors.length); assert.ok(B.psa(s, b, unc(), 200000, 5).errors.length); assert.ok(B.psa(s, b, unc(), 100, 5, 'prediction').errors.some(x => /between-study variance/.test(x)));
  const o = spec(); o.costs.well = 8e307; o.uncertainty = {}; assert.ok(B.psa(o, b, { uptakeSe: 0, uptakeCorrelation: 'independent', eligibleSe: 0 }, 50, 5).errors.length, 'overflow refused, not reported');
  const t = bud(); t.years = 11; assert.ok(B.psa(s, t, unc(), 50, 5).errors.length);
});

test('psa: reproducible by seed, with zero uncertainty every draw equals the point estimate, with the point-estimate uptake the median is near it', () => {
  const s = spec(); s.uncertainty = {}; s.effect.se = 0; const b = bud(), z = B.psa(s, b, { uptakeSe: 0, uptakeCorrelation: 'independent', eligibleSe: 0 }, 50, 7), pt = B.run(s, b);
  assert.equal(z.errors.length, 0); z.perDraw.total.forEach(v => close(v, pt.total, 1e-10, 'point total')); assert.equal(z.summary.total.q025, z.summary.total.q975); assert.equal(z.summary.peakYearMode, pt.rows.reduce((bi, r, i, a) => r.incremental > a[bi].incremental ? i : bi, 0) + 1);
  const a = B.psa(spec(), b, unc(), 200, 11, 'confidence', { threshold: 5e6 }), c = B.psa(spec(), b, unc(), 200, 11, 'confidence', { threshold: 5e6 });
  assert.deepEqual(a.perDraw.total, c.perDraw.total); assert.deepEqual(a.summary, c.summary); assert.ok(a.summary.pExceed >= 0 && a.summary.pExceed <= 1);
  const base = B.run(spec(), b); assert.ok(a.summary.total.q025 < base.total && base.total < a.summary.total.q975, 'the point estimate is inside the 95% range');
});

test('hand-off: existing budget fields unchanged, the probabilistic block is added, and absent when the probabilistic run is not given', () => {
  const s = spec(), b = bud(), pt = B.run(s, b), h0 = { nice_reference_case_flags: [], budget_impact_year1: null }, q = B.psa(s, b, unc(), 100, 5, 'confidence', { threshold: 4e6 });
  const plain = B.applyToHandoff(JSON.parse(JSON.stringify(h0)), pt); assert.ok(!('budget_impact_probabilistic' in plain)); assert.equal(plain.budget_impact_year1, pt.year1);
  pt.psa = q; const h = B.applyToHandoff(JSON.parse(JSON.stringify(h0)), pt);
  for (const k of ['budget_impact_year1', 'budget_impact']) assert.ok(k in h); for (const k of ['years', 'eligible_basis', 'eligible', 'uptake_of_starters', 'discount_rate', 'net_by_year', 'net_total', 'net_total_discounted']) assert.ok(k in h.budget_impact, k);
  assert.equal(h.budget_impact_year1, pt.year1); const p = h.budget_impact_probabilistic; assert.equal(p.draws, 100); assert.equal(p.net_by_year.length, 5); assert.equal(p.threshold, 4e6); assert.ok(h.nice_reference_case_flags.includes('budget_impact_probabilistic') && h.nice_reference_case_flags.includes('budget_impact_cohort_timing'));
  close(p.net_total.mean, q.summary.total.mean, 1e-12, 'hand-off mean');
});

test('regressions found in review: a draw that is not a number is refused (not read as the typed value), extreme Beta shapes are refused, the beta quantile is tail-accurate, summaries that overflow are refused', () => {
  const b = bud(), z = { uptakeSe: 0, uptakeCorrelation: 'independent', eligibleSe: 0 };
  const s1 = spec(); s1.uncertainty = { pEvent: 0.35707142 }; const r1 = B.psa(s1, b, z, 100, 20261231); assert.ok(r1.errors.length && /not a number \(pEvent\)|too large|cannot be drawn/.test(r1.errors.join('|')) && !r1.summary, 'NaN pEvent draws: ' + r1.errors.join('|'));
  const s2 = spec(); s2.uncertainty = { drugInt: 1e-160 }; const r2 = B.psa(s2, b, z, 100, 5); assert.ok(r2.errors.length && !r2.summary, 'NaN cost draws: ' + r2.errors.join('|'));
  const r3 = B.psa(spec(), Object.assign(bud(), { uptake: [0.5, 0.5, 0.5, 0.5, 0.5] }), { uptakeSe: 1e-160, uptakeCorrelation: 'shared', eligibleSe: 0 }, 100, 5); assert.ok(r3.errors.length && /too large|so little/.test(r3.errors.join('|')) && !r3.summary, 'infinite Beta shapes: ' + r3.errors.join('|'));
  assert.ok(B.validateUnc(bud(), { uptakeSe: 0.0001, uptakeCorrelation: 'shared', eligibleSe: 0 }).length, 'a shape above 1e5 is refused');
  close(B.incBeta(0.5, 1e5, 1e5), 0.5, 1e-8, 'symmetric incomplete beta'); const v = B.betaQuantile(1e-4, 0.1, 0.1); close(B.incBeta(v, 0.1, 0.1), 1e-4, 1e-9, 'tail quantile of Beta(0.1, 0.1)');
  assert.ok(Number.isNaN(B.betaQuantile(0.5, Infinity, 1)) && Number.isNaN(B.betaQuantile(0.5, NaN, 1)) && Number.isNaN(B.betaQuantile(1.5, 1, 1)));
  const big = spec(); big.uncertainty = {}; big.effect.se = 0; big.costs = { drugInt: 1e305, drugComp: 0, well: 0, prog: 0 }; big.settings = { horizon: 1, counting: 'beginning', discountCosts: 0, discountQalys: 0 };
  const r4 = B.psa(big, { eligible: 1, mode: 'new', uptake: [1], years: 1, discountRate: 0 }, z, 200, 5); assert.equal(r4.errors.length, 0); assert.ok(Number.isFinite(r4.summary.total.mean) && relDiff(r4.summary.total.mean, 1e305) < 1e-12, 'the mean of 200 finite totals of 1e305 is 1e305, not Infinity: ' + r4.summary.total.mean);
  big.costs.drugInt = 1e308; assert.ok(B.psa(big, { eligible: 5, mode: 'new', uptake: [1], years: 1, discountRate: 0 }, z, 200, 5).errors.some(x => /overflow|too large/.test(x)), 'a total that overflows is refused');
  assert.equal(B.MAX_PSA_DRAWS, 5000);
});
