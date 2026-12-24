// bayesmeta bench, lane A: bayesian-ma (full Bayesian panel bayes-full.js, conditional panels parity-b1.js and
// parity-b2.js) against the fault classes of the 24 Dec 2026 audit of bayesmeta 3.5 (78 findings; the 13
// critical checks C1-C13 were re-run on CRAN bayesmeta 3.5, R 4.6.0, and all reproduce).
// These are PINS: behaviours the page does not share ON THESE INPUTS. Each truth is derived independently of
// both the page and bayesmeta (R trapezoid reference in bayesmeta-bench-a-bayesian-ma.json, or the brute-force
// integrals and closed forms written out below).
//   finding 1      shrinkage mode searched inside the 10%-90% quantiles of the overall mean
//   findings 3, 5  results that change when every estimate is shifted (bayesmeta: summary.bmr, ess)
//   findings 27/28 unit-dependent modes and intervals; failure at outcomes of order 1e-4 or 1e5
//   finding 29     underflow with many studies (600 studies, SE 3 to 6)
//   finding 13     a wide proper prior judged improper, Bayes factors withheld
//   finding 10     density off by the prior's normalising constant
//   finding 30     P(tau <= x) falling back to 0 for large x
//   findings 11, 12, 31-36  zero SE, k = 1, duplicate labels
//   references     every bayesmeta number pinned by this page's tests is a closed-form conditional quantity
// Not pinned here (open drafts): SDs at a shift of 1e6 (#1599); scales beyond 1e-9 / 1e76 (#1663); priors the
// grid cannot hold (#1690).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '../../../..');
const require = createRequire(import.meta.url);
const BF = require(path.join(root, 'bayesian-ma/bayes-full.js'));
const P1 = require(path.join(root, 'bayesian-ma/parity-b1.js'));
const P2 = require(path.join(root, 'bayesian-ma/parity-b2.js'));
const REF = JSON.parse(fs.readFileSync(path.join(here, 'bayesmeta-bench-a-bayesian-ma.json'), 'utf8'));
const Y = [0.1, 0.35, -0.2, 0.8, 0.4], SE = [0.2, 0.15, 0.3, 0.25, 0.1];
const mk = (y, se) => y.map((v, i) => ({ est: v, se: se[i] }));
const HN = { type: 'halfnormal', scale: 0.5 };
const KEYS = ['mode', 'median', 'mean', 'lower', 'upper', 'slower', 'supper'];

// ---- finding 1: shrinkage estimates of studies far from the overall mean
for (const c of REF.cases) {
  test(`shrinkage estimates, ${c.id} (k = ${c.y.length}, half-normal(${c.hn})): mode, median, mean, SD and 95% limits equal the independent R reference`, () => {
    const r = BF.fit(mk(c.y, c.se), { tauPrior: { type: 'halfnormal', scale: c.hn } });
    let bmOff = 0;
    r.shrink.forEach((s, i) => {
      const sd = c.sd[i];
      assert.ok(Math.abs(s.mode - c.mode[i]) <= 1e-6 * sd, `study ${i + 1} mode: page ${s.mode}, reference ${c.mode[i]} (bayesmeta ${c.bm_mode[i]})`);
      for (const key of ['median', 'mean', 'lower', 'upper']) assert.ok(Math.abs(s[key] - c[key][i]) <= 1e-9 * sd, `study ${i + 1} ${key}: page ${s[key]}, reference ${c[key][i]}`);
      assert.ok(Math.abs(s.sd / sd - 1) <= 1e-9, `study ${i + 1} SD`);
      assert.equal(s.multimodal, false);
      if (Math.abs(c.bm_mode[i] - c.mode[i]) > 0.01 * sd) bmOff++;
    });
    // for the record: how many of bayesmeta 3.5's own shrinkage modes miss the same reference by > 0.01 SD
    assert.equal(bmOff, { outlier: 6, 'outlier-hn2': 1, sj2007: 16 }[c.id]);
  });
}
test('y = (0,0,0,0,0,5), SE 0.3: the mode of the outlying study is 4.787, not a value inside the range of the overall mean', () => {
  const c = REF.cases.find((x) => x.id === 'outlier');
  const r = BF.fit(mk(c.y, c.se), { tauPrior: { type: 'halfnormal', scale: 0.5 } });
  assert.ok(Math.abs(r.shrink[5].mode - 4.7869556366582) < 1e-6);
  assert.ok(Math.abs(c.bm_mode[5] - 1.5513837447046) < 1e-6, 'bayesmeta 3.5 value recorded in the reference file');
  // the shortest interval is consistent with the density: mass = level, equal density at both ends, mode inside
  for (const s of r.shrink) assert.ok(s.slower < s.mode && s.mode < s.supper && s.supper - s.slower <= s.upper - s.lower + 1e-12);
});

// ---- findings 3, 5: shift invariance (bayesmeta: summary.bmr mean and SD 0 at +200; ess 1e-11 at +20)
for (const prior of [HN, { type: 'halfcauchy', scale: 0.5 }, { type: 'uniform', upper: 4 }, { type: 'jeffreys' }, { type: 'dumouchel' }]) {
  test(`every estimate shifted by 20, 200 and 1e4: all summaries shift by exactly that amount (${prior.type})`, () => {
    const r0 = BF.fit(mk(Y, SE), { tauPrior: prior });
    for (const sh of [20, 200, 1e4]) {
      const r = BF.fit(mk(Y.map((v) => v + sh), SE), { tauPrior: prior });
      for (const key of KEYS.concat('sd')) assert.ok(Math.abs(r.tau[key] - r0.tau[key]) <= 1e-7, `tau.${key} at +${sh}`);
      const groups = [['mu', r.mu, r0.mu], ['pred', r.pred, r0.pred]].concat(r.shrink.map((s, i) => ['study ' + (i + 1), s, r0.shrink[i]]));
      for (const [name, q, q0] of groups) {
        for (const key of KEYS) assert.ok(Math.abs(q[key] - sh - q0[key]) <= 1e-7, `${name}.${key} at +${sh}: ${q[key] - sh} vs ${q0[key]}`);
        assert.ok(Math.abs(q.sd - q0.sd) <= 1e-4 * q0.sd, `${name}.sd at +${sh}`);     // loses digits as the shift grows (3e-5 at 1e4); fixed in #1599
      }
      assert.ok(Math.abs(r.log_bf_tau0 - r0.log_bf_tau0) <= 1e-9 || r0.log_bf_tau0 == null);
    }
  });
}
test('normal effect prior shifted with the data (+200): marginal likelihood and both Bayes factors unchanged', () => {
  const o = (sh) => ({ tauPrior: HN, muPrior: { type: 'normal', mean: sh, sd: 2 } });
  const r0 = BF.fit(mk(Y, SE), o(0)), r = BF.fit(mk(Y.map((v) => v + 200), SE), o(200));
  assert.ok(Math.abs(r.logml - r0.logml) < 1e-9 && Math.abs(r.log_bf_tau0 - r0.log_bf_tau0) < 1e-9);
  assert.ok(Math.abs(r.mu.mean - 200 - r0.mu.mean) < 1e-9 && Math.abs(r.mu.sd - r0.mu.sd) < 1e-9);
});
test('conditional panels: mean shifts, SD, I2 and the tau^2 estimators do not move when every estimate is shifted by 200', () => {
  const rows = (sh) => mk(Y.map((v) => v + sh), SE).map((x, i) => ({ label: 's' + i, ...x }));
  const a = P1.posterior(rows(0), { tau: 0.2, flat: true }), b = P1.posterior(rows(200), { tau: 0.2, flat: true });
  assert.ok(Math.abs(b.mean - 200 - a.mean) < 1e-12 && b.sd === a.sd);
  assert.equal(P2.I2(rows(200), 0.2), P2.I2(rows(0), 0.2));
  for (const m of ['DL', 'HE', 'HS', 'HSk', 'SJ', 'EB']) assert.ok(Math.abs(P2[m](rows(200)) - P2[m](rows(0))) < 1e-10, m);
});

// ---- findings 27, 28: the unit of the outcome (bayesmeta: mode of mu 0.320 for 0.335 at data / 1000; errors at 1e-4, 1e5)
for (const mkPrior of [(c) => ({ type: 'halfnormal', scale: 0.5 * c }), (c) => ({ type: 'halfcauchy', scale: 0.5 * c }), (c) => ({ type: 'uniform', upper: 4 * c }), () => ({ type: 'dumouchel' }), () => ({ type: 'jeffreys' })]) {
  test(`data (and prior scale) times 1e-4, 1e-3, 1e3 and 1e5: the same fit (${mkPrior(1).type})`, () => {
    const r0 = BF.fit(mk(Y, SE), { tauPrior: mkPrior(1) });
    for (const c of [1e-4, 1e-3, 1e3, 1e5]) {
      const r = BF.fit(mk(Y.map((v) => v * c), SE.map((v) => v * c)), { tauPrior: mkPrior(c) });
      const groups = [['tau', r.tau, r0.tau], ['mu', r.mu, r0.mu], ['pred', r.pred, r0.pred]].concat(r.shrink.map((s, i) => ['study ' + (i + 1), s, r0.shrink[i]]));
      for (const [name, q, q0] of groups) for (const key of KEYS.concat('sd')) {
        if (q0[key] == null) { assert.equal(q[key], null); continue; }
        assert.ok(Math.abs(q[key] / c - q0[key]) <= 1e-6, `${name}.${key} at x${c}: ${q[key] / c} vs ${q0[key]}`);
      }
      if (r0.log_bf_tau0 != null) assert.ok(Math.abs(r.log_bf_tau0 - r0.log_bf_tau0) <= 1e-9);
    }
  });
}
test('conditional panels: I2 unchanged and tau^2 estimators scale by c^2 at c = 1e-4 and 1e5', () => {
  const rows = (c) => mk(Y.map((v) => v * c), SE.map((v) => v * c)).map((x, i) => ({ label: 's' + i, ...x }));
  for (const c of [1e-4, 1e5]) {
    assert.ok(Math.abs(P2.I2(rows(c), 0.2 * c) - P2.I2(rows(1), 0.2)) < 1e-12);
    for (const m of ['DL', 'HE', 'HS', 'HSk', 'SJ', 'EB']) assert.ok(Math.abs(P2[m](rows(c)) / (c * c) / P2[m](rows(1)) - 1) < 1e-9, m);
  }
});

// ---- brute force for a half-normal or uniform tau prior: trapezoid in tau, mu integrated in closed form
function brute(y, se, prior, mu, tMax, N = 400000) {
  const k = y.length, h = tMax / N, A0 = mu ? 1 / mu.sd ** 2 : 0, m0 = mu ? mu.mean : 0, rows = [];
  let mx = -Infinity;
  for (let j = 0; j <= N; j++) {
    const t = j * h, w = (j === 0 || j === N) ? h / 2 : h;
    let A = A0, B = A0 * m0, ll = 0;
    for (let i = 0; i < k; i++) { const V = se[i] ** 2 + t * t; A += 1 / V; B += y[i] / V; }
    const m = B / A;
    for (let i = 0; i < k; i++) { const V = se[i] ** 2 + t * t; ll -= 0.5 * (Math.log(2 * Math.PI * V) + (y[i] - m) ** 2 / V); }
    if (mu) ll -= 0.5 * (Math.log(2 * Math.PI / A0) + A0 * (m0 - m) ** 2);
    ll += 0.5 * Math.log(2 * Math.PI / A);
    const lp = prior.type === 'uniform' ? -Math.log(prior.upper) : Math.log(2) - 0.5 * Math.log(2 * Math.PI) - Math.log(prior.scale) - 0.5 * (t / prior.scale) ** 2;
    const l = Math.log(w) + ll + lp;
    rows.push([l, t, m, 1 / A, j === 0 ? ll : 0]); if (l > mx) mx = l;
  }
  let Z = 0, Em = 0, Em2 = 0, Et = 0;
  for (const r of rows) { const e = Math.exp(r[0] - mx); Z += e; Em += e * r[2]; Em2 += e * (r[3] + r[2] * r[2]); Et += e * r[1]; }
  return { logml: mx + Math.log(Z), mean: Em / Z, sd: Math.sqrt(Em2 / Z - (Em / Z) ** 2), tauMean: Et / Z, loglik0: rows[0][4] };
}

// ---- finding 29: many studies (bayesmeta: "non-finite function value" with 600 studies, SE 3 to 6)
test('600 studies with SEs between 3 and 6: fitted, and equal to a brute-force integral', () => {
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const nrm = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const se = [], y = [];
  for (let i = 0; i < 600; i++) { const e = 3 + 3 * rnd(); se.push(e); y.push(5 + nrm() * Math.sqrt(e * e + 16)); }
  const prior = { type: 'halfnormal', scale: 10 };
  const r = BF.fit(mk(y, se), { tauPrior: prior, shrinkFull: false });
  const b = brute(y, se, prior, null, 30, 60000);
  assert.ok(Math.abs(r.mu.mean - b.mean) < 1e-8 && Math.abs(r.mu.sd / b.sd - 1) < 1e-8, `mu ${r.mu.mean} (${r.mu.sd}) vs ${b.mean} (${b.sd})`);
  assert.ok(Math.abs(r.tau.mean / b.tauMean - 1) < 1e-8);
  assert.ok(Math.abs(r.log_bf_tau0 - (b.loglik0 - b.logml)) < 1e-6, `log BF ${r.log_bf_tau0} vs ${b.loglik0 - b.logml}`);
  assert.ok(r.log_bf_tau0 < -50 && Number.isFinite(r.log_bf_tau0), 'far beyond the range where a likelihood on the probability scale underflows');
});

// ---- finding 13: wide proper priors (bayesmeta: dunif(0, 10000) and half-normal(1e5) flagged improper)
test('uniform(0, 10000) and half-normal(1e5): treated as proper; Bayes factors and marginal likelihood equal brute force', () => {
  const mu = { mean: 0, sd: 2 };
  for (const prior of [{ type: 'uniform', upper: 10000 }, { type: 'halfnormal', scale: 1e5 }]) {
    const r = BF.fit(mk(Y, SE), { tauPrior: prior, muPrior: { type: 'normal', ...mu } });
    assert.equal(r.priorProper, true);
    // the likelihood is negligible beyond tau = 200 (it decays like tau^-5); the prior density there is flat to 1e-6
    const b = brute(Y, SE, prior, mu, 200, 2000000);
    assert.ok(Math.abs(r.logml - b.logml) < 2e-6, `${prior.type} log marginal likelihood ${r.logml} vs ${b.logml}`);
    assert.ok(Math.abs(r.log_bf_tau0 - (b.loglik0 - b.logml)) < 2e-6, `${prior.type} log BF tau = 0`);
    assert.ok(Number.isFinite(r.bf_mu0) && r.bf_mu0 > 0);
    assert.ok(Math.abs(r.mu.mean - b.mean) < 1e-6 && Math.abs(r.mu.sd / b.sd - 1) < 1e-5);
  }
});

// ---- finding 10: normalisation
test('the tau density shown integrates to 1 and the marginal likelihood carries the prior constant (half-normal(0.5), normal effect prior)', () => {
  const mu = { mean: 0, sd: 2 }, r = BF.fit(mk(Y, SE), { tauPrior: HN, muPrior: { type: 'normal', ...mu } });
  let s = 0; const N = 200000, h = 6 / N;
  for (let j = 0; j <= N; j++) s += r.tauPdf(j * h) * ((j === 0 || j === N) ? h / 2 : h);
  assert.ok(Math.abs(s - 1) < 1e-8, 'integral of the tau posterior density ' + s);
  const b = brute(Y, SE, HN, mu, 6);
  assert.ok(Math.abs(r.logml - b.logml) < 1e-8 && Math.abs(r.log_bf_tau0 - (b.loglik0 - b.logml)) < 1e-8);
  assert.ok(Math.abs(r.mu.mean - b.mean) < 1e-9 && Math.abs(r.mu.sd / b.sd - 1) < 1e-9);
  // no prior the user can choose is unnormalised: every proper family is a normalised density
  assert.deepEqual(Object.keys(BF.PRIORS || {}).filter((k) => !['halfnormal', 'halfcauchy', 'halft', 'uniform', 'exponential', 'lognormal', 'jeffreys', 'dumouchel', 'conventional'].includes(k)), []);
});

// ---- finding 30: P(tau <= x) for large x (bayesmeta: P(tau <= 1000) = 1 but P(tau <= 10000) = 0)
test('P(tau <= x) is non-decreasing and stays 1 for large x', () => {
  for (const prior of [HN, { type: 'halfcauchy', scale: 0.5 }, { type: 'uniform', upper: 10000 }, { type: 'jeffreys' }]) {
    const r = BF.fit(mk(Y, SE), { tauPrior: prior });
    let prev = 0;
    for (const x of [0, 1e-3, 0.1, 0.3, 1, 10, 1000, 1e4, 1e9, 1e30, 1e300, Infinity]) { const p = r.tauCdf(x); assert.ok(p >= prev - 1e-15 && p <= 1, `${prior.type} P(tau <= ${x}) = ${p}`); prev = p; }
    assert.ok(r.tauCdf(1e4) > 1 - 1e-6 && r.tauCdf(1e300) > 1 - 1e-6 && r.tauCdf(Infinity) === 1);
    assert.equal(r.tauCdf(-1), 0);
  }
});

// ---- findings 11, 12, 31-36: zero SE, k = 1, duplicate labels
test('a zero or negative SE is refused with the study named (no fit with all weight on that study)', () => {
  for (const prior of [HN, { type: 'jeffreys' }, { type: 'dumouchel' }, { type: 'conventional' }]) {
    assert.throws(() => BF.fit([{ est: 0, se: 0 }, { est: 0.5, se: 0.1 }, { est: 1, se: 0.1 }], { tauPrior: prior }), /Study 1 SE = 0: must be positive/);
    assert.throws(() => BF.fit([{ est: 0.2, se: 0.1 }, { est: 0.3, se: -0.2 }], { tauPrior: prior }), /Study 2 SE = -0.2: must be positive/);
  }
  assert.throws(() => P1.posterior([{ label: 'a', est: 0.2, se: 0.1 }, { label: 'b', est: 0.3, se: 0 }], { tau: 0.2, flat: true }), /Row 2 \(b\): SE = 0: must be positive/);
});
test('k = 1: a proper tau prior gives the single study back with tau at its prior; the improper Jeffreys prior is refused in words', () => {
  const r = BF.fit([{ est: 0.2, se: 0.1 }], { tauPrior: HN });
  assert.ok(Math.abs(r.mu.median - 0.2) < 1e-12 && Math.abs(r.shrink[0].median - 0.2) < 1e-12);
  assert.ok(Math.abs(r.tau.median - 0.5 * 0.6744897501960817) < 1e-9, 'half-normal(0.5) median');
  assert.ok(Math.abs(r.shrink[0].sd - 0.1) < 1e-9, 'the shrinkage estimate of the only study keeps its own SE');
  assert.throws(() => BF.fit([{ est: 0.2, se: 0.1 }], { tauPrior: { type: 'jeffreys' } }), /Posterior is improper: Jeffreys/);
  for (const type of ['dumouchel', 'conventional']) assert.ok(Number.isFinite(BF.fit([{ est: 0.2, se: 0.1 }], { tauPrior: { type } }).tau.median), type);
});
test('duplicate study labels: fitted, rows kept in input order', () => {
  const st = [{ label: 'A', est: 0.2, se: 0.1 }, { label: 'A', est: 0.9, se: 0.2 }, { label: 'A', est: 0.4, se: 0.2 }];
  const r = BF.fit(st, { tauPrior: HN });
  assert.deepEqual(r.labels, ['A', 'A', 'A']);
  assert.ok(r.shrink[0].median < r.shrink[2].median && r.shrink[2].median < r.shrink[1].median);
});

// ---- references: every bayesmeta number this page's tests pin is a closed-form conditional quantity
test('bayesmeta values in the page fixtures (cond.moment, I2, uisd, study forest rows) equal their closed forms to 1e-12', () => {
  const F = JSON.parse(fs.readFileSync(path.join(root, 'bayesian-ma/tests/fixtures/parity-oracle.json'), 'utf8'));
  const F2 = JSON.parse(fs.readFileSync(path.join(root, 'bayesian-ma/tests/fixtures/parity-b2-oracle.json'), 'utf8'));
  const V = JSON.parse(fs.readFileSync(path.join(here, 'bayesian-ma-r-validation.json'), 'utf8'));
  const cond = (y, se, tau, A0, m0) => { let A = A0, B = A0 * m0; y.forEach((v, i) => { const w = 1 / (se[i] ** 2 + tau * tau); A += w; B += w * v; }); return [B / A, 1 / Math.sqrt(A)]; };
  const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));
  assert.equal(F.cases.length, 18);
  for (const c of F.cases) {
    const [m, s] = cond(c.y, c.se, c.tau, c.flat ? 0 : 1 / c.priorSD ** 2, c.mu0);
    assert.ok(rel(m, c.mean) < 1e-12 && rel(s, c.sd) < 1e-12);
    assert.ok(rel(Math.sqrt(c.n.reduce((a, b) => a + b) / c.se.reduce((a, x) => a + 1 / (x * x), 0)), c.uisd) < 1e-12);
    c.se.forEach((x, i) => assert.ok(rel(x * Math.sqrt(c.n[i]), c.individual[i]) < 1e-12));
    c.y.forEach((v, i) => { const z = 1.959963984540054; [v, v - z * c.se[i], v + z * c.se[i]].forEach((x, j) => { assert.ok(rel(x, c.forest[i][j]) < 1e-12); assert.ok(rel(Math.exp(x), c.ratioForest[i][j]) < 1e-12); }); });
  }
  for (const c of F2.cases) c.grid.forEach((t, j) => {
    const [m, s] = cond(c.y, c.se, t, 1 / 1.3 ** 2, 0.4);
    assert.ok(rel(m, c.curve[j][0]) < 1e-12 && rel(s, c.curve[j][1]) < 1e-12);
    const w = c.se.map((x) => 1 / (x * x)), sw = w.reduce((a, b) => a + b), typ = (c.y.length - 1) / (sw - w.reduce((a, b) => a + b * b, 0) / sw);
    assert.ok(Math.abs(t * t / (t * t + typ) - c.I2[j]) < 1e-12);
  });
  const bm = V.cases.filter((c) => c.bayesmeta);
  assert.equal(bm.length, 5);
  for (const c of bm) assert.ok(Math.abs(c.bayesmeta.mean - c.mu) <= 1e-12 * c.sd && Math.abs(c.bayesmeta.sd / c.sd - 1) < 1e-12);
});
test('the one integrated bayesmeta number kept in a fixture (integratedExample, not used by any test) is a grid approximation: the page differs from it by 1.4e-3 posterior SDs', () => {
  const F = JSON.parse(fs.readFileSync(path.join(root, 'bayesian-ma/tests/fixtures/parity-oracle.json'), 'utf8'));
  const r = BF.fit(mk([12, 11, 10], [0.01, 0.04, 0.1]), { tauPrior: HN, muPrior: { type: 'normal', mean: 0.4, sd: 1.3 } });
  const d = [r.mu.lower - F.integratedExample[0], r.mu.upper - F.integratedExample[1]].map((x) => Math.abs(x) / r.mu.sd);
  assert.ok(d[0] < 2e-3 && d[1] < 1e-3 && d[0] > 1e-4, `differences in posterior SDs: ${d}`);
});
