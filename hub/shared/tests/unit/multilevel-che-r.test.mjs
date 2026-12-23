// Correlated and hierarchical effects panel (multilevel-ma/che-engine.js) against R:
// metafor vcalc + rma.mv, clubSandwich coef_test / conf_int (CR2, Satterthwaite), metafor robust(), and an
// independent exact maximisation with full-matrix CR2 formulas (multilevel-ma/validate/che-reference.R).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const app = join(here, '..', '..', '..', '..', 'multilevel-ma');
const E = createRequire(import.meta.url)(join(app, 'che-engine.js'));
const ref = JSON.parse(readFileSync(join(app, 'validate', 'che-reference.json'), 'utf8'));
const rowsOf = (name) => { const s = ref.sets[name]; return s.study.map((c, i) => ({ cluster: c, y: s.yi[i], v: s.vi[i] })); };
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
const SMALL = new Set(['assink.thousandths', 'assink.tenthousandths']);          // data in small units: R's tolerances are absolute
const ILL = (f) => f.set === 'berkey1998' && f.rho === 0.95;                     // covariance near singular: log-likelihood near -1556
const cache = new Map();
const page = (f, level) => { const key = [f.set, f.rho, f.model, f.method, level].join('|'); if (!cache.has(key)) cache.set(key, E.fit(rowsOf(f.set), { rho: f.rho, model: f.model, method: f.method, level: level || 0.95 })); return cache.get(key); };
const scale = (f) => { const v = ref.sets[f.set].vi; return v.reduce((a, b) => a + b, 0) / v.length; };

test('reference: 27 data sets, 524 fits, R and package versions recorded', () => {
  assert.equal(Object.keys(ref.sets).length, 27);
  assert.equal(ref.fits.length, 524);
  assert.match(ref.info.metafor, /^4\.8/); assert.match(ref.info.clubSandwich, /^0\.7\.1/);
  assert.equal(ref.fits.filter((f) => f.shipped.error || f.exact.error || f.exact.club.error).length, 0);
});

test('the page is at the exact maximum that R reaches with analytic gradients (all 524 fits)', () => {
  const mx = { ll: 0, mu: 0, se: 0, tau2: 0, omega2: 0, score: 0 }; let ill = 0;
  for (const f of ref.fits) {
    const r = page(f), x = f.exact, s2 = scale(f), ys = Math.max(Math.sqrt(s2), Math.abs(x.mu));
    assert.ok(r.logLik >= x.ll - 1e-8, `${f.set} ${f.rho} ${f.model} ${f.method}: page log-likelihood below R's exact maximum`);
    if (ILL(f)) { ill++; assert.ok(Math.abs(r.logLik - x.ll) < 1e-8); assert.ok(Math.abs(r.tau2 - x.tau2) / s2 < 1e-3); assert.ok(rel(r.cr2.se, x.cr2se) < 1e-7); continue; }
    mx.ll = Math.max(mx.ll, Math.abs(r.logLik - x.ll)); mx.mu = Math.max(mx.mu, Math.abs(r.mu - x.mu) / ys); mx.se = Math.max(mx.se, rel(r.modelBased.se, x.se));
    mx.tau2 = Math.max(mx.tau2, Math.abs(r.tau2 - x.tau2) / s2); mx.omega2 = Math.max(mx.omega2, Math.abs(r.omega2 - x.omega2) / s2);
    r.score.forEach((g, i) => { if (f.model === 'CE' && i === 1) return; if (r.boundary[i]) assert.ok(g <= 1e-9 / s2, 'the likelihood must not rise from a boundary estimate'); else mx.score = Math.max(mx.score, Math.abs(g) * s2); });
    assert.equal(r.tau2 === 0, x.tau2 === 0, `${f.set} ${f.rho} ${f.model} ${f.method}: boundary of tau2`);
    assert.equal(r.omega2 === 0, x.omega2 === 0, `${f.set} ${f.rho} ${f.model} ${f.method}: boundary of omega2`);
  }
  console.log('page vs exact R maximum:', JSON.stringify(mx), 'ill-conditioned fits compared separately:', ill);
  assert.ok(mx.ll < 2e-10); assert.ok(mx.mu < 1e-9); assert.ok(mx.se < 1e-8); assert.ok(mx.tau2 < 1e-7); assert.ok(mx.omega2 < 1e-7); assert.ok(mx.score < 1e-9);
});

test('CR2 standard error and Satterthwaite df equal the full-matrix formulas in R (all fits) and clubSandwich on the same variances', () => {
  const mx = { ownSe: 0, ownDf: 0, clubSe: 0, clubDf: 0, p: 0, ci: 0, ci90: 0 }; let zeroSe = 0, compared = 0;
  for (const f of ref.fits) {
    const r = page(f), x = f.exact, ys = Math.max(Math.sqrt(scale(f)), Math.abs(x.mu)), tol = ILL(f) ? 1e-7 : 1e-8;
    assert.ok(rel(r.cr2.se, x.cr2se) < tol, `${f.set} ${f.rho} ${f.model} ${f.method} CR2 SE`); assert.ok(rel(r.cr2.df, x.cr2df) < tol, `${f.set} ${f.rho} ${f.model} ${f.method} df`);
    if (!ILL(f)) { mx.ownSe = Math.max(mx.ownSe, rel(r.cr2.se, x.cr2se)); mx.ownDf = Math.max(mx.ownDf, rel(r.cr2.df, x.cr2df)); }
    if (SMALL.has(f.set)) { if (x.club.se === 0) zeroSe++; continue; }               // clubSandwich fails there: next test
    if (ILL(f)) { assert.ok(rel(r.cr2.se, x.club.se) < 1e-7 && rel(r.cr2.df, x.club.df) < 1e-7 && Math.abs(r.cr2.upper - x.club.upper) / ys < 1e-6); continue; }
    compared++;
    mx.clubSe = Math.max(mx.clubSe, rel(r.cr2.se, x.club.se)); mx.clubDf = Math.max(mx.clubDf, rel(r.cr2.df, x.club.df)); mx.p = Math.max(mx.p, Math.abs(r.cr2.p - x.club.p));
    mx.ci = Math.max(mx.ci, Math.abs(r.cr2.lower - x.club.lower) / ys, Math.abs(r.cr2.upper - x.club.upper) / ys);
    const r90 = page(f, 0.9); mx.ci90 = Math.max(mx.ci90, Math.abs(r90.cr2.lower - x.club90.lower) / ys, Math.abs(r90.cr2.upper - x.club90.upper) / ys);
  }
  console.log('page vs R CR2:', JSON.stringify(mx), 'fits compared with clubSandwich:', compared, 'small-unit fits where clubSandwich returns SE 0:', zeroSe);
  assert.ok(mx.clubSe < 1e-7); assert.ok(mx.clubDf < 1e-7); assert.ok(mx.p < 1e-8); assert.ok(mx.ci < 1e-8); assert.ok(mx.ci90 < 1e-8);
});

test('shipped metafor + clubSandwich + robust(): same answer on ordinary data', () => {
  const mx = { ll: 0, mu: 0, se: 0, cr2se: 0, df: 0, p: 0, cr1se: 0, cr1p: 0, ci: 0 }; let n = 0;
  for (const f of ref.fits) {
    if (SMALL.has(f.set)) continue;
    const r = page(f), h = f.shipped, ys = Math.max(Math.sqrt(scale(f)), Math.abs(h.mu)); n++;
    assert.ok(r.logLik >= h.ll - 1e-8, `${f.set} ${f.rho} ${f.model} ${f.method}: page below metafor`);
    mx.ll = Math.max(mx.ll, r.logLik - h.ll); mx.mu = Math.max(mx.mu, Math.abs(r.mu - h.mu) / ys); mx.se = Math.max(mx.se, rel(r.modelBased.se, h.se));
    mx.cr2se = Math.max(mx.cr2se, rel(r.cr2.se, h.cr2.se)); mx.df = Math.max(mx.df, rel(r.cr2.df, h.cr2.df)); mx.p = Math.max(mx.p, Math.abs(r.cr2.p - h.cr2.p));
    mx.cr1se = Math.max(mx.cr1se, rel(r.cr1.se, h.cr1.se)); mx.cr1p = Math.max(mx.cr1p, Math.abs(r.cr1.p - h.cr1.p)); assert.equal(r.cr1.df, h.cr1.df);
    mx.ci = Math.max(mx.ci, Math.abs(r.modelBased.lower - h.ci[0]) / ys, Math.abs(r.modelBased.upper - h.ci[1]) / ys, Math.abs(r.cr1.lower - h.cr1.lower) / ys, Math.abs(r.cr2.upper - h.cr2.upper) / ys);
  }
  console.log('page vs shipped R (default control), ordinary data:', n, 'fits', JSON.stringify(mx));
  assert.equal(n, 484);
  assert.ok(mx.ll < 1e-6); assert.ok(mx.mu < 1e-4); assert.ok(mx.se < 1e-4); assert.ok(mx.cr2se < 1e-4); assert.ok(mx.df < 1e-4); assert.ok(mx.p < 1e-4); assert.ok(mx.cr1se < 1e-4); assert.ok(mx.ci < 1e-4);
});

test('known example: dat.assink2016, rho 0.6, CHE, REML', () => {
  const f = ref.fits.find((x) => x.set === 'assink2016' && x.rho === 0.6 && x.model === 'CHE' && x.method === 'REML'), r = page(f);
  assert.ok(Math.abs(r.mu - 0.3677548857) < 2e-7); assert.ok(Math.abs(r.cr2.se - 0.0969720180) < 2e-7); assert.ok(Math.abs(r.cr2.df - 14.5333376) < 2e-5);
  assert.ok(Math.abs(r.logLik - f.shipped.ll) < 1e-7); assert.equal(r.studies, 17); assert.equal(r.k, 100);
});

test('R fails on data in small units; the page gives the rescaled answer', () => {
  // The same data divided by 1,000 and 10,000: every estimate must scale exactly, R's does not.
  let short = 0, worst = 0, zero = 0, total = 0, tooSmall = 0, worstSe = 1, lowDf = 0;
  for (const f of ref.fits) {
    if (!SMALL.has(f.set)) continue; total++;
    const c = f.set === 'assink.thousandths' ? 1000 : 1e4;
    const base = page({ set: 'assink2016', rho: f.rho, model: f.model, method: f.method }), r = page(f);
    assert.ok(rel(r.mu * c, base.mu) < 1e-9, 'estimate scales'); assert.ok(rel(r.cr2.se * c, base.cr2.se) < 1e-8, 'CR2 SE scales'); assert.ok(rel(r.cr2.df, base.cr2.df) < 1e-8, 'df unchanged');
    assert.ok(Math.abs(r.tau2 * c * c - base.tau2) < 1e-9 && Math.abs(r.omega2 * c * c - base.omega2) < 1e-9, 'variances scale');
    assert.ok(Math.abs(r.cr2.p - base.cr2.p) < 1e-9, 'p unchanged');
    const h = f.shipped, d = r.logLik - h.ll;
    if (d > 1e-6) { short++; worst = Math.max(worst, d); }
    // clubSandwich on the exact variances (so metafor's stop plays no part): SE 0, or too small with too few df
    const cs = f.exact.club;
    if (cs.se === 0) zero++;
    else { const q = cs.se / f.exact.cr2se; if (q < 0.999) { tooSmall++; worstSe = Math.min(worstSe, q); } if (cs.df < 0.75 * f.exact.cr2df) lowDf++; }
  }
  console.log(`small units: ${total} fits; metafor short of the maximum in ${short} (up to ${worst.toFixed(2)} log-likelihood units); clubSandwich SE exactly 0 in ${zero}, too small in ${tooSmall} (down to ${(100 * worstSe).toFixed(1)}% of the true CR2 SE), df more than a quarter too low in ${lowDf}`);
  assert.equal(total, 40); assert.equal(short, 7); assert.ok(worst > 100); assert.equal(zero, 20); assert.equal(tooSmall, 20); assert.ok(worstSe < 0.65 && worstSe > 0.6); assert.equal(lowDf, 20);
});

test('one effect size per study: CHE is refused, CE equals the ordinary random-effects model whatever rho is', () => {
  const rows = rowsOf('sim1').filter((r, i, a) => a.findIndex((q) => q.cluster === r.cluster) === i);
  assert.throws(() => E.fit(rows, { model: 'CHE' }), (e) => e.refusal && /one effect size/.test(e.message));
  const a = E.fit(rows, { model: 'CE', rho: 0 }), b = E.fit(rows, { model: 'CE', rho: 0.9 });
  assert.ok(Math.abs(a.mu - b.mu) < 1e-12 && Math.abs(a.tau2 - b.tau2) < 1e-12 && Math.abs(a.cr2.se - b.cr2.se) < 1e-12);
});

test('refusals: bad correlation, too few rows or studies, bad values', () => {
  const rows = rowsOf('sim1');
  for (const rho of [-0.1, 1, 1.2, NaN, '0.6']) assert.throws(() => E.fit(rows, { rho }), (e) => e.refusal === true);
  assert.throws(() => E.fit(rows.slice(0, 2)), (e) => e.refusal === true);
  assert.throws(() => E.fit(rows.map((r) => ({ ...r, cluster: 'a' }))), (e) => e.refusal && /two studies/.test(e.message));
  assert.throws(() => E.fit(rows.map((r, i) => i ? r : { ...r, v: 0 })), (e) => e.refusal === true);
  assert.throws(() => E.fit(rows, { model: 'HE' }), (e) => e.refusal === true);
  assert.throws(() => E.fit(rows, { level: 95 }), (e) => e.refusal === true);
});

test('the order of the rows does not matter', () => {
  const a = E.fit(rowsOf('konstantopoulos2011')), b = E.fit(rowsOf('konstantopoulos.unsorted'));
  assert.ok(Math.abs(a.mu - b.mu) < 1e-11 && rel(a.cr2.se, b.cr2.se) < 1e-9 && rel(a.cr2.df, b.cr2.df) < 1e-9 && Math.abs(a.logLik - b.logLik) < 1e-9);
});

test('sensitivity table, R code and CSV', () => {
  const rows = rowsOf('assink2016'), r = E.fit(rows, { rho: 0.6 }), sv = E.sensitivity(rows, [0, 0.2, 0.4, 0.6, 0.8, 0.9], {});
  assert.equal(sv.length, 6); assert.ok(sv.every((x) => !x.error)); assert.equal(sv[3].mu, r.mu);
  const code = E.rCall(rows, r);
  assert.match(code, /vcalc\(vi, cluster = study, obs = esid, data = dat, rho = 0\.6\)/); assert.match(code, /random = ~ 1 \| study\/esid/); assert.match(code, /coef_test\(res, vcov = "CR2"/);
  assert.match(E.rCall(rows, E.fit(rows, { model: 'CE', method: 'ML', level: 0.9 })), /random = ~ 1 \| study, data = dat, method = "ML", level = 90\)[\s\S]*level = 0\.9\)/);
  const lines = E.csv(r, sv).trim().split('\r\n');
  assert.equal(lines.length, 7); assert.equal(lines[0].split(',').length, 20); assert.ok(lines[1].startsWith('0.6,CHE,REML,100,17,'));
});

test('Student t used for the robust lines agrees with R (p-values and limits above) and inverts itself', () => {
  for (const df of [1.3, 2.7, 14.53, 60, 400]) for (const p of [0.25, 0.05, 0.025, 0.005, 1e-6]) assert.ok(rel(E._ptUpper(E._qtUpper(p, df), df), p) < 1e-10);
});
