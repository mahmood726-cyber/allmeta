// bma-tau-priors/empirical-priors.js against R: bayesmeta 3.5 (TurnerEtAlPrior, RhodesEtAlPrior, bayesmeta()) and the same
// posterior by adaptive quadrature in base R (bma-tau-priors/validate/empirical-priors-reference.R, .json), and against the two
// published tables (empirical-priors-published.json, transcribed from PubMed Central).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const E = require(join(root, 'bma-tau-priors', 'empirical-priors.js'));
const B = require(join(root, 'shared', 'bma-tau.js'));
const ref = JSON.parse(readFileSync(join(root, 'bma-tau-priors', 'validate', 'empirical-priors-reference.json'), 'utf8'));
const pub = JSON.parse(readFileSync(join(root, 'bma-tau-priors', 'validate', 'empirical-priors-published.json'), 'utf8'));
const nn = (x) => (x === 'NaN' || x === null ? NaN : x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : x);
const rel = (a, b) => { a = nn(a); b = nn(b); if (a === b || (Number.isNaN(a) && Number.isNaN(b))) return 0; return Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300); };
const prior = (fam, c) => (c.marginal ? E[fam]() : E[fam]({ outcome: c.outcome, comparator1: c.comparator1, comparator2: c.comparator2, area: c['area.arg'] }));
const fitPrior = (f) => { const a = [].concat(f.args || []); return a.length ? E[f.family]({ outcome: a[0], comparator1: a[1], comparator2: a[2], area: a[3] }) : E[f.family](); };
const cache = new Map();
const post = (f) => { const key = f.set + '|' + f.prior; if (!cache.has(key)) cache.set(key, E.posterior(f.y, f.v, fitPrior(f))); return cache.get(key); };

test('reference: every setting of the two bayesmeta functions (145 + 217 calls) and 104 posteriors', () => {
  assert.match(ref.provenance.versions.bayesmeta, /^3\.5/);
  assert.equal(ref.turner.length, 145); assert.equal(ref.rhodes.length, 217); assert.equal(ref.fits.length, 104);
  assert.equal(ref.levels.turner.length, 16); assert.equal(ref.levels.rhodes.length, 8); assert.deepEqual(ref.levels.areas, ['other', 'respiratory', 'cancer']);
  assert.equal(new Set(ref.fits.map((f) => f.set)).size, 13); assert.equal(new Set(ref.fits.map((f) => f.prior)).size, 8);
});

test('every setting: parameters and label identical to bayesmeta; density, CDF and quantiles of the prior to 1e-13', () => {
  let n = 0, worst = 0;
  for (const [fam, list] of [['turner', ref.turner], ['rhodes', ref.rhodes]]) for (const c of list) { if (c.error) continue; n++;
    const p = prior(fam, c);
    assert.deepEqual(p.tau2, c.tau2); assert.ok(rel(p.tau[0], c.tau[0]) < 1e-15 && rel(p.tau[1], c.tau[1]) < 1e-15);
    assert.equal(p.label, c.label); assert.equal(p.outcome, c['outcome.type']); assert.equal(p.comparison, c['comparison.type']);
    ref.levels.taus.forEach((t, i) => { const d = Math.max(rel(E.density(p, t), c.d[i]), Math.abs(E.density(p, t, true) - c.logd[i]), rel(E.cdf(p, t), c.p[i])); worst = Math.max(worst, d); assert.ok(d < 1e-13, `${p.label} tau=${t}: ${d}`); });
    ref.levels.ps.forEach((q, i) => { const d = rel(E.quantile(p, q), c.q[i]); worst = Math.max(worst, d); assert.ok(d < 1e-13, `${p.label} p=${q}: ${d}`); });
  }
  assert.equal(n, 322); assert.ok(worst < 2e-14, String(worst));
});

test('placebo or control against placebo or control: R stops with "subscript out of bounds" (40 calls), the page refuses with a reason', () => {
  const err = ref.turner.concat(ref.rhodes).filter((c) => c.error); assert.equal(err.length, 40);
  for (const c of err) { assert.equal(c.error, 'subscript out of bounds'); assert.equal(c.comparator1, 'placebo / control'); assert.equal(c.comparator2, 'placebo / control');
    assert.throws(() => prior(c['area.arg'] ? 'rhodes' : 'turner', c), (e) => e.refusal === true && /not a comparison in these tables/.test(e.message)); }
  assert.throws(() => E.turner({ outcome: 'headache', comparator1: 'pharmacological', comparator2: 'placebo / control' }), (e) => e.refusal === true);
  assert.throws(() => E.rhodes({ outcome: ref.levels.rhodes[0], comparator1: 'pharmacological', comparator2: 'placebo / control', area: 'heart' }), (e) => e.refusal === true);
});

test('the built-in tables equal the published ones: Turner Table IV (80 cells) and Rhodes Table 3 (24 cells), and the general settings', () => {
  assert.deepEqual(E.TURNER.outcomes, pub.turner2015.outcomes); assert.deepEqual(E.TURNER.comparisons, pub.turner2015.comparisons);
  let n = 0;
  pub.turner2015.cells.forEach((row, i) => row.forEach((cellv, j) => { assert.deepEqual([E.TURNER.mu[i][j], E.TURNER.sigma[i][j]], cellv); n++; }));
  assert.equal(n, 80); assert.deepEqual(E.TURNER.marginal, pub.turner2015.general);
  assert.deepEqual(E.RHODES.outcomes, pub.rhodes2015.outcomes); assert.deepEqual(E.RHODES.comparisons, pub.rhodes2015.comparisons);
  n = 0; pub.rhodes2015.cells.forEach((row, i) => row.forEach((cellv, j) => { assert.deepEqual([E.RHODES.areas.other.location[i][j], E.RHODES.areas.other.scale[i][j]], cellv); n++; }));
  assert.equal(n, 24); assert.deepEqual(E.RHODES.marginal, pub.rhodes2015.general);
  // the comparator pairs reach the right column, in either order
  assert.equal(E.turner({ outcome: 'pain', comparator1: 'placebo / control', comparator2: 'non-pharmacological' }).comparison, 'non-pharmacological vs. placebo / control');
  assert.equal(E.turner({ outcome: 'pain', comparator1: 'non-pharmacological', comparator2: 'pharmacological' }).tau2[0], -0.80);
  assert.equal(E.rhodes({ outcome: ref.levels.rhodes[0], comparator1: 'placebo / control', comparator2: 'non-pharmacological' }).comparison, 'non-pharmacological (any)');
});

test('Rhodes Table 3, mental health with a non-pharmacological intervention: printed -3.85, but the printed median and the appendix tables imply -2.85', () => {
  const loc = E.RHODES.areas.other.location, med = pub.rhodes2015.printed_median_tau2;
  // every printed median is within 8% of exp(location), except this cell (0.058 against exp(-3.85) = 0.021)
  let off = 0; loc.forEach((row, i) => row.forEach((l, j) => { const r = med[i][j] / Math.exp(l); if (r > 1.08 || r < 0.92) { off++; assert.deepEqual([i, j], [5, 2]); assert.ok(r > 2.7 && r < 2.8, String(r)); } }));
  assert.equal(off, 1); assert.ok(Math.abs(med[5][2] / Math.exp(-2.85) - 1) < 0.01);
  // within Table 3 the third column is 0.14 above the first in the seven other rows; and both appendix tables are a constant shift of Table 3 except in this cell
  loc.forEach((row, i) => { const d = Math.round((row[2] - row[0]) * 100) / 100; if (i === 5) assert.equal(d, -0.86); else assert.equal(d, 0.14); });
  const shift = (area) => loc.map((row, i) => row.map((l, j) => Math.round((E.RHODES.areas[area].location[i][j] - l) * 100) / 100));
  shift('respiratory').forEach((row, i) => row.forEach((d, j) => { if (i === 5 && j === 2) assert.equal(d, -0.91); else assert.ok(d === -1.9 || d === -1.91, `${i},${j}: ${d}`); }));
  shift('cancer').forEach((row, i) => row.forEach((d, j) => { if (i === 5 && j === 2) assert.equal(d, 3.56); else if (i === 2 && j === 0) assert.equal(d, 2.3); else assert.ok(d === 2.55 || d === 2.56, `${i},${j}: ${d}`); }));
  const o = { outcome: 'mental health outcome', comparator1: 'non-pharmacological', comparator2: 'placebo / control' };
  const printed = E.rhodes(o), implied = E.rhodes(Object.assign({ implied: true }, o));
  assert.equal(printed.tau2[0], -3.85); assert.match(printed.notes.join(' '), /printed as t\(-3\.85, 1\.93\^2, 5\)/); assert.match(printed.notes.join(' '), /worked example in the same paper .* uses -3\.85 too/); assert.doesNotMatch(printed.notes.join(' '), /misprint/i); assert.equal(printed.implied, false);
  assert.equal(implied.tau2[0], -2.85); assert.equal(implied.tau2[1], 1.93); assert.equal(implied.implied, true); assert.match(implied.notes.join(' '), /in place of the printed -3\.85/);
  assert.ok(Math.abs(E.priorSummary(implied).tau2.median - 0.058) < 0.0005); assert.ok(Math.abs(E.priorSummary(printed).tau2.median - 0.0213) < 0.0001);
  // the option exists only for that cell
  assert.equal(E.rhodes(Object.assign({ implied: true, area: 'respiratory' }, o)).implied, false);
  assert.equal(E.rhodes({ implied: true, outcome: 'mental health outcome', comparator1: 'pharmacological', comparator2: 'placebo / control' }).tau2[0], -2.99);
  // the two other cells that break the pattern are used as bayesmeta has them, with a note
  assert.match(E.rhodes({ outcome: ref.levels.rhodes[2], comparator1: 'pharmacological', comparator2: 'placebo / control', area: 'cancer' }).notes.join(' '), /-0\.13/);
  assert.match(E.rhodes({ outcome: ref.levels.rhodes[0], comparator1: 'non-pharmacological', comparator2: 'placebo / control', area: 'respiratory' }).notes.join(' '), /2\.21/);
  assert.match(E.rCode([{ yi: 0.1, vi: 0.01 }, { yi: 0.2, vi: 0.02 }], implied), /dt\(\(log\(tau\) - \(-1\.425\)\) \/ 0\.965, df = 5, log = TRUE\)/);
});

// ---- posteriors ----
const scaleOf = (f) => Math.max(Math.sqrt(Math.min(...f.v)), Math.abs(nn(f.own.mu.q[2]) - nn(f.own.mu.q[0])));
const absd = (a, b) => (nn(a) === nn(b) ? 0 : Math.abs(nn(a) - nn(b)));

test('posterior with each prior: summaries agree with R quadrature using the same cutoff (104 fits)', () => {
  const w = { location: 0, sd: 0, shortest: 0, tau: 0, tauShortest: 0, logZ: 0, p0: 0 }; let n = 0;
  for (const f of ref.fits) { assert.ok(!f.own.error, f.set + ' ' + f.prior); n++;
    const r = post(f), o = f.own, s = scaleOf(f);
    w.logZ = Math.max(w.logZ, absd(r.logMarginal, o.logZ)); w.p0 = Math.max(w.p0, absd(r.mu.pBelow0, o.mu['p.below.0']));
    for (const nm of ['mu', 'theta']) { const a = r[nm], b = o[nm];
      w.location = Math.max(w.location, absd(a.mean, b.mean) / s, absd(a.median, b.q[1]) / s, absd(a.central[0], b.q[0]) / s, absd(a.central[1], b.q[2]) / s);
      w.sd = Math.max(w.sd, rel(a.sd, b.sd)); w.shortest = Math.max(w.shortest, absd(a.shortest[0], b.shortest[0]) / s, absd(a.shortest[1], b.shortest[1]) / s); }
    w.tau = Math.max(w.tau, rel(r.tau.mean, o.tau.mean), rel(r.tau.sd, o.tau.sd), rel(r.tau.median, o.tau.q[1]), rel(r.tau.central[0], o.tau.q[0]), rel(r.tau.central[1], o.tau.q[2]));
    w.tauShortest = Math.max(w.tauShortest, rel(r.tau.shortest[0], o.tau.shortest[0]), rel(r.tau.shortest[1], o.tau.shortest[1])); }
  assert.equal(n, 104);
  assert.ok(w.logZ < 1e-13, 'logZ ' + w.logZ); assert.ok(w.p0 < 1e-13, 'p0 ' + w.p0); assert.ok(w.location < 1e-12, 'location ' + w.location); assert.ok(w.sd < 1e-12, 'sd ' + w.sd);
  assert.ok(w.shortest < 1e-10, 'shortest ' + w.shortest); assert.ok(w.tau < 1e-12, 'tau ' + w.tau); assert.ok(w.tauShortest < 1e-9, 'tau shortest ' + w.tauShortest);
});

test('bayesmeta with the Turner priors (52 fits): tau agrees to 1e-9; mu and new-study SDs differ from the page quadrature by up to 1%', () => {
  let n = 0; const w = { tau: 0, tauShort: 0, muMean: 0, muSd: 0, muQ: 0, thetaSd: 0, thetaQ: 0 };
  for (const f of ref.fits) { if (f.family !== 'turner') continue; assert.ok(!f['bm.error'], f.set); n++;
    const r = post(f), s = scaleOf(f), b = f['bm.tau'];
    w.tau = Math.max(w.tau, rel(b.mean, r.tau.mean), rel(b.sd, r.tau.sd), rel(b.median, r.tau.median), rel(b.q[0], r.tau.central[0]), rel(b.q[2], r.tau.central[1]));
    w.tauShort = Math.max(w.tauShort, rel(b.shortest[0], r.tau.shortest[0]), rel(b.shortest[1], r.tau.shortest[1]));
    const m = f['bm.mu'], t = f['bm.theta'];
    w.muMean = Math.max(w.muMean, absd(m.mean, r.mu.mean) / s); w.muSd = Math.max(w.muSd, rel(m.sd, r.mu.sd)); w.muQ = Math.max(w.muQ, absd(m.q[0], r.mu.central[0]) / s, absd(m.q[2], r.mu.central[1]) / s, absd(m.median, r.mu.median) / s);
    w.thetaSd = Math.max(w.thetaSd, rel(t.sd, r.theta.sd)); w.thetaQ = Math.max(w.thetaQ, absd(t.q[0], r.theta.central[0]) / s, absd(t.q[2], r.theta.central[1]) / s); }
  assert.equal(n, 52);
  assert.ok(w.tau < 1e-9, 'tau ' + w.tau); assert.ok(w.tauShort < 1e-2, 'tau shortest ' + w.tauShort);   // bayesmeta finds the shortest interval by a numerical search
  assert.ok(w.muMean < 1e-4, 'mu mean ' + w.muMean); assert.ok(w.muSd > 1e-3 && w.muSd < 6e-3, 'mu sd ' + w.muSd); assert.ok(w.muQ < 2e-3, 'mu quantiles ' + w.muQ);
  assert.ok(w.thetaSd > 5e-3 && w.thetaSd < 1.2e-2, 'theta sd ' + w.thetaSd); assert.ok(w.thetaQ < 6e-3, 'theta quantiles ' + w.thetaQ);
});

test('bayesmeta with the Rhodes priors and its default tolerance: all 52 fits stop inside integrate() (also on desktop R 4.6.0, checked separately); the page gives the posterior', () => {
  const kinds = {}; let n = 0;
  for (const f of ref.fits) { if (f.family !== 'rhodes') continue; n++;
    assert.ok(f['bm.error'], f.set + ' ' + f.prior); kinds[f['bm.error']] = (kinds[f['bm.error']] || 0) + 1;
    const r = post(f); assert.ok(Number.isFinite(r.mu.mean) && r.mu.sd > 0 && r.tau.central[1] > r.tau.central[0] && r.tau.central[0] > 0, f.set + ' ' + f.prior); }
  assert.equal(n, 52);
  assert.deepEqual(kinds, { 'extremely bad integrand behaviour': 16, 'roundoff error is detected in the extrapolation table': 15, 'the integral is probably divergent': 21 });
  // this includes the example of bayesmeta's own help page for RhodesEtAlPrior (dat.normand1999)
  assert.ok(ref.fits.some((f) => f.set === 'dat.normand1999 (SMD, k = 9)' && f.family === 'rhodes' && f['bm.error'] === 'the integral is probably divergent'));
});

test('bayesmeta with the Rhodes priors and rel.tol.integrate = 1e-6: the fits that complete agree with the page; with two studies R prints finite SDs where the true ones are infinite', () => {
  assert.equal(ref.rhodes_tol.length, 52);
  let ok = 0; const errs = {}, w = { tau: 0, mu: 0, theta: 0, sd: 0 }; let two = 0;
  for (const t of ref.rhodes_tol) {
    assert.equal(t['rel.tol.integrate'], 1e-6);
    const f = ref.fits.find((g) => g.set === t.set && g.prior === t.prior); assert.ok(f && f.family === 'rhodes', t.set + ' ' + t.prior);
    if (t.error) { errs[t.error] = (errs[t.error] || 0) + 1; continue; }
    ok++; const r = post(f), s = scaleOf(f), ts = r.tau.central[1] - r.tau.central[0];
    w.tau = Math.max(w.tau, absd(t.tau.q[0], r.tau.central[0]) / ts, absd(t.tau.q[1], r.tau.median) / ts, absd(t.tau.q[2], r.tau.central[1]) / ts);
    w.mu = Math.max(w.mu, absd(t.mu.mean, r.mu.mean) / s, absd(t.mu.q[0], r.mu.central[0]) / s, absd(t.mu.q[2], r.mu.central[1]) / s);
    w.theta = Math.max(w.theta, absd(t.theta.q[0], r.theta.central[0]) / s, absd(t.theta.q[2], r.theta.central[1]) / s);
    if (f.y.length === 2) { two++;   // E(tau^2) is infinite: the likelihood falls as 1/tau and the prior as 1/(tau log(tau)^6)
      assert.equal(r.tau.sd, Infinity); assert.equal(r.mu.sd, Infinity); assert.equal(r.theta.sd, Infinity);
      assert.ok(Number.isFinite(t.mu.sd) && t.mu.sd > 0 && Number.isFinite(t.theta.sd), t.set + ' ' + t.prior); assert.equal(t.tau.sd, null);
    } else w.sd = Math.max(w.sd, rel(t.tau.sd, r.tau.sd), rel(t.mu.sd, r.mu.sd), rel(t.theta.sd, r.theta.sd)); }
  // the three that ran out of time (5 minutes each, k = 37) are slow only in the WebAssembly build; on desktop R they complete (41 of 52)
  assert.equal(ok, 38); assert.deepEqual(errs, { 'the integral is probably divergent': 11, 'reached elapsed time limit': 3 }); assert.equal(two, 6);
  assert.ok(w.tau < 3e-5, 'tau ' + w.tau); assert.ok(w.mu < 2e-3, 'mu ' + w.mu); assert.ok(w.theta < 5e-3, 'theta ' + w.theta); assert.ok(w.sd > 2e-2 && w.sd < 5e-2, 'sd ' + w.sd);
});

// ---- round 15: the R code follows the chosen interval level ----
test('R code asks for the chosen probability level, not always 95%', () => {
  const rows = [{ yi: 0.1, vi: 0.01 }, { yi: 0.2, vi: 0.02 }], p = E.turner();
  const r90 = E.rCode(rows, p, 0.9), r99 = E.rCode(rows, p, 0.99), r95 = E.rCode(rows, p);
  assert.match(r90, /mu\.p = c\(0\.05, 0\.95\)/); assert.match(r90, /tau\.p = c\(0\.05, 0\.5, 0\.95\)/);
  assert.match(r90, /post\.interval\(mu\.level = 0\.9, method = "shortest"\)/);
  assert.match(r90, /post\.interval\(tau\.level = 0\.9, method = "shortest"\)/);
  assert.doesNotMatch(r90, /post\.interval\([^)]*mu\.level[^)]*tau\.level/);   // bayesmeta refuses both in one call
  assert.match(r99, /mu\.p = c\(0\.005, 0\.995\)/); assert.match(r99, /tau\.p = c\(0\.005, 0\.5, 0\.995\)/);
  assert.match(r99, /post\.interval\(mu\.level = 0\.99, method = "shortest"\)/);
  assert.match(r99, /post\.interval\(tau\.level = 0\.99, method = "shortest"\)/);
  assert.match(r95, /mu\.p = c\(0\.025, 0\.975\)/);
  assert.doesNotMatch(r90, /0\.025|0\.975/);
});

// ---- round 16: bayesmeta (real, 3.x, in webR) on effects -0.5,-0.1,-0.8,0.2,-0.35 with variances 0.04,0.06,0.09,0.05,0.03 ----
// RhodesEtAlPrior: rel.tol.integrate = 1e-6 stops with "the integral is probably divergent"; 1e-5 completes (mu median -0.2915).
// post.interval(mu.level =, tau.level =) in one call returns NA ("need to supply EITHER tau.level OR mu.level, not both").
test('R code for a Rhodes log-t prior uses rel.tol.integrate = 1e-5 and one post.interval call per parameter', () => {
  const rows = [-0.5, -0.1, -0.8, 0.2, -0.35].map((yi, i) => ({ yi, vi: [0.04, 0.06, 0.09, 0.05, 0.03][i] }));
  const code = E.rCode(rows, E.rhodes(), 0.9);
  assert.match(code, /rel\.tol\.integrate = 1e-5\)/); assert.doesNotMatch(code, /rel\.tol\.integrate = 1e-6/);
  assert.match(code, /post\.interval\(mu\.level = 0\.9, method = "shortest"\)/);
  assert.match(code, /post\.interval\(tau\.level = 0\.9, method = "shortest"\)/);
});
