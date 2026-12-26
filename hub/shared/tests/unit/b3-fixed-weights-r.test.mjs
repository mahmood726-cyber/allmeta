// pubbias-tests/fixed-weights.js (step-function selection model with fixed weights, Vevea & Woods 2005) against R:
// metafor 4.8-0 selmodel(type = "stepfun", steps, delta), weightr 2.0.2 weightfunct(weights = ), and a direct
// maximisation of the same log-likelihood written out in R (pubbias-tests/validate/fixed-weights-reference.R).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const F = require(join(root, 'pubbias-tests', 'fixed-weights.js'));
const ref = JSON.parse(readFileSync(join(root, 'pubbias-tests', 'validate', 'fixed-weights-reference.json'), 'utf8'));
const key = (o) => [o.set, o.ee, o.scenario, o.alt].join('|');
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
const page = new Map();
const fitFor = (o) => {
  const k = key(o);
  if (!page.has(k)) { const d = ref.data[o.set], s = ref.scenarios[o.scenario]; page.set(k, F.fit(d.yi, d.vi, { steps: s.steps, delta: s.delta, alternative: o.alt, model: o.ee ? 'EE' : 'RE' })); }
  return page.get(k);
};
const scale = (o) => { const d = ref.data[o.set]; return Math.sqrt(d.vi.reduce((a, b) => a + b, 0) / d.vi.length); };   // a typical standard error: the unit of the data

test('reference: 33 data sets, 9 sets of weights, 3 kinds of p-value, 2 models', () => {
  assert.equal(Object.keys(ref.data).length, 33);
  assert.equal(Object.keys(ref.scenarios).length, 9);
  assert.equal(ref.opt.length, 33 * 9 * 3 * 2);
  assert.equal(ref.sel.length, ref.opt.length);
  assert.equal(ref.weightr.length, 33 * 9 * 2);
  assert.equal(ref.provenance.versions.metafor, '4.8.0');
  // the direct maximisation in R has no answer for the random-effects fits of the data in thousandths: numDeriv
  // steps to a negative variance there. Those 27 fits are checked below against the same data in ordinary units.
  const failed = ref.opt.filter((o) => o.error);
  assert.equal(failed.length, 27); assert.ok(failed.every((o) => o.set === 'tiny.scale' && !o.ee && /function returns NA/.test(o.error)));
});

test('the Vevea and Woods table of the page is the one in the reference (metafor documentation)', () => {
  for (const s of F.VW) { assert.deepEqual(F.VW_STEPS, ref.scenarios[s.id].steps); assert.deepEqual(s.delta, ref.scenarios[s.id].delta); }
  assert.deepEqual(F.vwScenarios().map((s) => s.id), ['mod1', 'sev1', 'mod2', 'sev2']);
});

// a fourth-order difference of the page's own log-likelihood: the standard error of an equal-effects fit, independently
const seByDifferences = (o) => {
  const d = ref.data[o.set], s = ref.scenarios[o.scenario], M = F._prepare(d.yi, d.vi, F.spec(s.steps, s.delta), o.alt), r = fitFor(o);
  const m0 = o.alt === 'less' ? -r.mu : r.mu, h = 1e-3 * scale(o), f = (m) => F._loglik(M, m, 0, 0).f;
  return 1 / Math.sqrt((-f(m0 + 2 * h) + 16 * f(m0 + h) - 30 * f(m0) + 16 * f(m0 - h) - f(m0 - 2 * h)) / (-12 * h * h));
};

test('against the direct maximisation in R: same log-likelihood, estimates and standard errors in every fit', () => {
  let ll = 0, mu = 0, tau2 = 0, se = 0, seTau = 0, boundary = 0, nSe = 0, n = 0, nearZero = 0;
  for (const o of ref.opt) {
    if (o.error) continue;
    const r = fitFor(o), u = scale(o); n++;
    ll = Math.max(ll, Math.abs(r.logLik - o.ll));
    assert.ok(r.logLik >= o.ll - 1e-9, key(o) + ': the page is below the R maximum');
    mu = Math.max(mu, Math.abs(r.mu - o.mu) / u);
    assert.equal(r.tau2 > 0, o.tau2 > 0, key(o) + ': boundary');
    if (o.tau2 > 0) tau2 = Math.max(tau2, Math.abs(r.tau2 - o.tau2) / (u * u)); else if (!o.ee) { boundary++; assert.equal(r.boundary, true); assert.ok(r.score[1] <= 0); }
    if (Number.isFinite(o.se) && o.se !== null) {
      const q = rel(r.se, o.se);
      // numDeriv takes steps relative to the parameter, so its second derivative loses digits when the estimate is
      // almost 0: there the page's analytic value is checked against differences of its own log-likelihood instead
      if (q > 1e-5) { nearZero++; assert.ok(o.ee && Math.abs(o.mu) < 1e-2 * u, key(o)); assert.ok(rel(r.se, seByDifferences(o)) < 1e-7, key(o)); assert.ok(q < 2e-4); } else { nSe++; se = Math.max(se, q); }
    }
    if (Number.isFinite(o.setau2) && o.setau2 !== null && Number.isFinite(r.seTau2)) seTau = Math.max(seTau, rel(r.seTau2, o.setau2));
  }
  console.log(`direct maximisation: ${n} fits, log-likelihood ${ll.toExponential(1)}, mean ${mu.toExponential(1)} and tau2 ${tau2.toExponential(1)} (in units of a typical SE), SE ${se.toExponential(1)} (${nSe} fits, ${nearZero} more where numDeriv is the weak side), SE of tau2 ${seTau.toExponential(1)}; tau2 = 0 in ${boundary} random-effects fits`);
  assert.equal(n, 1755); assert.equal(nearZero, 1);
  assert.ok(ll < 1e-9); assert.ok(mu < 1e-6); assert.ok(tau2 < 1e-4); assert.ok(se < 1e-5); assert.ok(seTau < 1e-4);
});

test('the unit of measurement does not matter: data in thousandths and in thousands give the rescaled fit of the original', () => {
  let n = 0;
  for (const o of ref.opt) {
    if (o.set !== 'tiny.scale' && o.set !== 'large.scale') continue;
    const c = o.set === 'tiny.scale' ? 1e-3 : 1e3, r = fitFor(o), b = fitFor({ ...o, set: 'bcg' }); n++;
    assert.ok(Math.abs(r.mu / c - b.mu) < 1e-9 && Math.abs(r.tau2 / (c * c) - b.tau2) < 1e-9, key(o));
    assert.ok(rel(r.se / c, b.se) < 1e-8 && Math.abs(r.logLik + r.k * Math.log(c) - b.logLik) < 1e-8, key(o));
  }
  assert.equal(n, 108);
});

test('the score is zero at every interior estimate and the derivatives are exact', () => {
  let worst = 0;
  for (const o of ref.opt) { const r = fitFor(o), u = scale(o); worst = Math.max(worst, Math.abs(r.score[0]) * u / r.k); if (!r.boundary && r.model === 'RE') worst = Math.max(worst, Math.abs(r.score[1]) * u * u / r.k); }
  assert.ok(worst < 1e-13, 'largest scaled score ' + worst);
  const d = ref.data.bcg, s = ref.scenarios.sev2;
  for (const alt of ['greater', 'less', 'two.sided']) {
    const M = F._prepare(d.yi, d.vi, F.spec(s.steps, s.delta), alt), mu = -0.7, t = 0.3, h = 1e-5;
    const a = F._loglik(M, mu, t, 2), f = (x, y) => F._loglik(M, x, y, 0).f, g = (x, y) => F._loglik(M, x, y, 1).g;
    assert.ok(rel(a.g[0], (f(mu + h, t) - f(mu - h, t)) / (2 * h)) < 1e-7);
    assert.ok(rel(a.g[1], (f(mu, t + h) - f(mu, t - h)) / (2 * h)) < 1e-7);
    assert.ok(rel(a.H[0][0], (g(mu + h, t)[0] - g(mu - h, t)[0]) / (2 * h)) < 1e-7);
    assert.ok(rel(a.H[0][1], (g(mu, t + h)[0] - g(mu, t - h)[0]) / (2 * h)) < 1e-7);
    assert.ok(rel(a.H[1][1], (g(mu, t + h)[1] - g(mu, t - h)[1]) / (2 * h)) < 1e-7);
  }
});

test('against metafor selmodel: never below it; same estimates wherever metafor reached the maximum', () => {
  const sel = new Map(ref.sel.map((o) => [key(o), o]));
  let same = 0, short = 0, worstShort = 0, mu = 0, tau2 = 0, se = 0, seTiny = 0, errors = 0, muShort = 0;
  for (const o of ref.opt) {
    const r = fitFor(o), m = sel.get(key(o)), u = scale(o);
    if (m.error) { errors++; continue; }
    const d = r.logLik - m.ll;
    assert.ok(d > -1e-8, key(o) + ': the page is below metafor by ' + d);
    assert.equal(m.LRTdf, 0);                                   // nothing is estimated in the selection function
    assert.deepEqual(r.counts, m.ptable);                       // studies per p-value interval
    if (d > 1e-6) { short++; worstShort = Math.max(worstShort, d); muShort = Math.max(muShort, Math.abs(r.mu - m.mu) / u); continue; }
    same++;
    mu = Math.max(mu, Math.abs(r.mu - m.mu) / u);
    if (m.tau2 > 0 && r.tau2 > 0) tau2 = Math.max(tau2, Math.abs(r.tau2 - m.tau2) / (u * u));
    // metafor's standard errors come from a numerical Hessian that depends on the unit of the data: in thousandths
    // it is up to 9% off (the same data in ordinary units agree), so that data set is compared separately
    if (Number.isFinite(m.se) && m.se !== null && Number.isFinite(r.metaforRule.se)) { if (o.set === 'tiny.scale') seTiny = Math.max(seTiny, rel(r.metaforRule.se, m.se)); else se = Math.max(se, rel(r.metaforRule.se, m.se)); }
  }
  console.log(`metafor: ${same} fits at the same maximum (mean within ${mu.toExponential(1)}, tau2 ${tau2.toExponential(1)} in units of a typical SE; SE ${se.toExponential(1)}), ${short} fits where metafor stops more than 1e-6 below the maximum (up to ${worstShort.toExponential(1)} in log-likelihood, mean off by up to ${muShort.toExponential(1)} SE units), ${errors} errors`);
  assert.equal(same + short + errors, ref.opt.length);
  assert.ok(mu < 5e-3); assert.ok(se < 5e-3); assert.ok(seTiny > 0.05 && seTiny < 0.1, 'metafor SE on data in thousandths: ' + seTiny);
  assert.deepEqual({ same, short, errors }, { same: 1580, short: 202, errors: 0 }); assert.ok(worstShort < 0.44);
  globalThis.__fw = { same, short, errors, worstShort };
});

test('against weightr: same estimates to the accuracy of its optimiser; weightr gives no standard errors for fixed weights', () => {
  let n = 0, mu = 0, tau2 = 0, errors = 0;
  for (const w of ref.weightr) {
    if (w.error) { errors++; continue; }
    const r = fitFor({ set: w.set, ee: w.ee, scenario: w.scenario, alt: 'greater' }), u = scale(w);
    n++; mu = Math.max(mu, Math.abs(r.mu - w.mu) / u); if (!w.ee) tau2 = Math.max(tau2, Math.abs(r.tau2 - w.tau2) / (u * u));
    assert.equal(w.nse, 0);
  }
  console.log(`weightr: ${n} fits, mean within ${mu.toExponential(1)} and tau2 within ${tau2.toExponential(1)} (units of a typical SE), ${errors} errors`);
  assert.equal(n + errors, ref.weightr.length);
  globalThis.__fwW = { n, mu, tau2, errors };
});

test('all weights equal: the model without selection (maximum likelihood)', () => {
  let worst = 0;
  for (const m of ref.ml) {
    const d = ref.data[m.set], r = F.unadjusted(d.yi, d.vi, { model: m.ee ? 'EE' : 'RE' }), u = Math.sqrt(d.vi.reduce((a, b) => a + b, 0) / d.vi.length);
    worst = Math.max(worst, Math.abs(r.mu - m.mu) / u, Math.abs(r.tau2 - m.tau2) / (u * u), Math.abs(r.logLik - m.ll));
    for (const alt of ['greater', 'less', 'two.sided']) assert.ok(Math.abs(fitFor({ set: m.set, ee: m.ee, scenario: 'none', alt }).logLik - r.logLik) < 1e-10);
  }
  assert.ok(worst < 1e-8, 'largest difference from rma ' + worst);
});

test('"less" is "greater" on the mirrored data; only the ratios of the weights matter (metafor uses 1 for the first weight whatever is passed)', () => {
  const d = ref.data.bcg, s = ref.scenarios.sev1, probe = (name) => ref.probe.find((p) => p.probe === name);
  const a = F.fit(d.yi, d.vi, { steps: s.steps, delta: s.delta, alternative: 'less' }), b = F.fit(d.yi.map((y) => -y), d.vi, { steps: s.steps, delta: s.delta, alternative: 'greater' });
  assert.ok(Math.abs(a.mu + b.mu) < 1e-12); assert.ok(Math.abs(a.tau2 - b.tau2) < 1e-12); assert.ok(Math.abs(a.se - b.se) < 1e-12);
  const x = F.fit(d.yi, d.vi, { steps: [0.025, 0.5], delta: [1, 0.7, 0.4] }), y = F.fit(d.yi, d.vi, { steps: [0.025, 0.5, 1], delta: [0.5, 0.35, 0.2] });
  assert.ok(Math.abs(x.mu - y.mu) < 1e-12 && Math.abs(x.tau2 - y.tau2) < 1e-12 && Math.abs(x.logLik - y.logLik) < 1e-12 && Math.abs(x.se - y.se) < 1e-12);
  const p1 = probe('first weight 0.5'), p2 = probe('same, first weight 1'), p3 = probe('first weight 2'), p4 = probe('steps without 1');
  assert.ok(Math.abs(p2.mu - x.mu) < 1e-5 && Math.abs(p2.ll - x.logLik) < 1e-9 && Math.abs(p4.mu - p2.mu) < 1e-12);
  // given weights 0.5, 0.35, 0.2 metafor fits 1, 0.35, 0.2 (and still prints 0.5): another model
  assert.deepEqual(p1.delta, [0.5, 0.35, 0.2]);
  const asMetafor = F.fit(d.yi, d.vi, { steps: [0.025, 0.5, 1], delta: [1, 0.35, 0.2] });
  assert.ok(Math.abs(p1.mu - asMetafor.mu) < 1e-5 && Math.abs(p1.ll - asMetafor.logLik) < 1e-9 && Math.abs(p1.mu - p2.mu) > 0.01);
  // given weights 2, 1 metafor fits 1, 1: no selection at all
  const none = F.unadjusted(d.yi, d.vi, {});
  assert.ok(Math.abs(p3.mu - none.mu) < 1e-5 && Math.abs(p3.ll - none.logLik) < 1e-9);
  assert.ok(Math.abs(F.fit(d.yi, d.vi, { steps: [0.025, 1], delta: [2, 1] }).mu - none.mu) > 0.01);
  // the R code of the page therefore divides the weights by the first one
  const code = F.rScript([{ label: 'halved', steps: [0.025, 0.5, 1], delta: [0.5, 0.35, 0.2] }, { label: 'first is 0', steps: [0.025, 1], delta: [0, 1] }], {});
  assert.match(code, /delta = c\(1, 0\.7, 0\.4\)/); assert.match(code, /selmodel\(\) cannot be given these weights/); assert.equal((code.match(/<- selmodel\(/g) || []).length, 1);
});

test('weights of 0: fitted when no study lies in that interval (as metafor), refused with the reason otherwise (metafor: "Error during the optimization")', () => {
  const d = ref.data.bcg, probe = (name) => ref.probe.find((p) => p.probe === name);
  const p = probe('zero weight, empty interval (greater)');
  const r = F.fit(d.yi, d.vi, { steps: p.steps, delta: p.deltaIn, alternative: p.alt });
  assert.deepEqual(r.counts, [0, 0, 13]);
  assert.ok(Math.abs(r.mu - p.mu) < 1e-5 && Math.abs(r.logLik - p.ll) < 1e-9 && rel(r.se, p.se) < 1e-5);
  // the same fit with a weight of 1e-9 there is the limit
  const near = F.fit(d.yi, d.vi, { steps: p.steps, delta: [1, 1e-9, 0.5], alternative: p.alt });
  assert.ok(Math.abs(near.mu - r.mu) < 1e-6);
  for (const name of ['zero weight, occupied interval', 'zero weight, occupied interval (less)', 'zero weight, empty interval (less)']) {
    const q = probe(name);
    assert.match(q.error, /Error during the optimization/);
    assert.throws(() => F.fit(d.yi, d.vi, { steps: q.steps, delta: q.deltaIn, alternative: q.alt }), /Study \d+ has a p-value of .* in an interval with weight 0/, name);
  }
  // an almost-zero first weight on an interval with three studies: metafor fits weights 1, 1, 0.5 instead
  const z = probe('near-zero weight, empty interval (less)');
  const asMetafor = F.fit(d.yi, d.vi, { steps: z.steps, delta: [1, 1, 0.5], alternative: 'less' }), asGiven = F.fit(d.yi, d.vi, { steps: z.steps, delta: z.deltaIn, alternative: 'less' });
  assert.deepEqual(asGiven.counts, [3, 5, 5]);
  assert.ok(Math.abs(z.mu - asMetafor.mu) < 1e-5 && Math.abs(z.mu - asGiven.mu) > 0.5);
});

test('refusals, the sensitivity table, CSV and R code', () => {
  const d = ref.data.hackshaw1998;
  assert.throws(() => F.fit(d.yi, d.vi, { steps: [0.025, 0.5], delta: [1, 0.5] }), /3 p-value intervals .* but 2 weights/);
  assert.throws(() => F.fit(d.yi, d.vi, { steps: [0.5, 0.025], delta: [1, 0.5, 0.2] }), /increasing order/);
  assert.throws(() => F.fit(d.yi, d.vi, { steps: [0, 0.5], delta: [1, 0.5, 0.2] }), /above 0 and at most 1/);
  assert.throws(() => F.fit(d.yi, d.vi, { steps: [0.025], delta: [1, -0.5] }), /cannot be negative/);
  assert.throws(() => F.fit(d.yi, d.vi, { steps: [0.025], delta: [0, 0] }), /At least one weight must be above 0/);
  assert.throws(() => F.fit(d.yi, d.vi, { steps: [0.025], delta: [1, 0.5], alternative: 'both' }), /alternative must be/);
  assert.throws(() => F.fit([0.1], [0.01], { steps: [0.025], delta: [1, 0.5] }), /At least 2 studies/);
  assert.throws(() => F.fit([0.1, NaN], [0.01, 0.02], { steps: [0.025], delta: [1, 0.5] }), /Study 2 needs a finite effect/);
  assert.throws(() => F.parseList('0.1, x', 'weights'), /"x" in the weights is not a number/);
  assert.deepEqual(F.parseList('0.025; .5 1', 'cut-points'), [0.025, 0.5, 1]);
  const S = F.sensitivity(d.yi, d.vi, F.vwScenarios(), { level: 0.9 });
  assert.equal(S.rows.length, 4);
  for (const r of S.rows) { assert.equal(r.level, 0.9); assert.ok(Math.abs(r.change - (r.mu - S.unadjusted.mu)) < 1e-15); assert.ok(Math.abs((r.upper - r.lower) / (2 * r.se) - 1.6448536269514722) < 1e-12); }
  const mixed = F.sensitivity(d.yi, d.vi, [{ id: 'a', label: 'A', steps: [0.025, 1], delta: [1, 0.5] }, { id: 'b', label: 'B', steps: [0.9999, 1], delta: [0, 1] }], {});
  assert.ok(Number.isFinite(mixed.rows[0].mu)); assert.match(mixed.rows[1].error, /weight 0/);
  const csv = F.toCSV(mixed).trim().split('\r\n');
  assert.equal(csv.length, 4); assert.match(csv[3], /Not fitted: Study/);
  assert.equal(Number(csv[2].split(',')[4]), mixed.rows[0].mu);
  const code = F.rScript(F.vwScenarios(), { alternative: 'less', model: 'EE', level: 0.9 });
  assert.match(code, /rma\(yi, vi, method = "EE", level = 90\)/); assert.match(code, /alternative = "less"/); assert.equal((code.match(/selmodel\(/g) || []).length, 4);
  assert.doesNotMatch(code, /weightr/);
  assert.match(F.rScript(F.vwScenarios(), {}), /weightr::weightfunct\(yi, vi, steps = c\(0\.005/);
});
