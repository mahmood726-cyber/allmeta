// multilevel-ma likelihood panel (multilevel-ma/likelihood-panel.js): ML and REML three-level fits with
// fit statistics, profile-likelihood CIs of both variance components, LRTs against each component = 0, t tests
// (dfs "residual" / "contain") and the multilevel I^2, against metafor 4.8-0 rma.mv / confint / anova.
// Fixture: fixtures/multilevel-likelihood-reference.json, made by ../_multilevel_lik_gen.mjs from the inputs in
// ../_multilevel_lik_cases.mjs (R and package versions and source md5s in its provenance block).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import { cases, read, sources } from '../_multilevel_lik_cases.mjs';

const require = createRequire(import.meta.url);
require('../../../../multilevel-ma/plus-engine.js'); // Student t functions, as on the page
const L = require('../../../../multilevel-ma/likelihood-panel.js');
const REML = require('../../../../shared/multilevel-reml.js');
const fixture = JSON.parse(readFileSync(new URL('../fixtures/multilevel-likelihood-reference.json', import.meta.url), 'utf8'));
const all = cases(), byId = new Map(all.map((c) => [c.id, c]));
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));
const near = (a, b, tol, what) => assert.ok(Number.isFinite(a) && rel(a, b) <= tol, `${what}: app ${a} vs R ${b} (${rel(a, b).toExponential(2)})`);
// Tolerances: sigma2 and I2 relative to the variance scale; beta, SE, test statistics and p-values; profile
// limits (R's uniroot tol 1e-12 with tightly converged refits). Reasons at each test.
const TOL = { sigma2: 1e-6, beta: 1e-6, ci: 1e-6 };
const fitted = fixture.cases.filter((c) => !c.error);
// Variances can be on any scale (dat.maire2019 is ~1e4); variance comparisons are relative to the data's scale.
const scale = (c) => Math.max(1, ...byId.get(c.id).rows.map((r) => r.v));
const app = new Map();
const fitOf = (c, test = 'z') => {
  const key = c.id + ' ' + c.method + ' ' + test;
  if (!app.has(key)) app.set(key, L.fit(byId.get(c.id).rows, { method: c.method, test }));
  return app.get(key);
};
// R's confint for component j: the run with the tight control if it is clean (no NA, no "<" or ">" bound: those
// mark profile refits that failed at the ends of the search range), else the re-run on the model fitted with
// metafor's default control (verify entry); null when neither is clean. A ">" upper bound is kept separately.
const clean = (v) => v && v.ci && !v.ci.includes(null) && v.lb_sign === '' && v.ub_sign === '';
const rInterval = (c, j) => [c['vc' + j], (c.verify || []).find((x) => x.type === 'default_ci' && x.comp === j)].find(clean) || null;
const rAbove = (c, j) => [c['vc' + j], (c.verify || []).find((x) => x.type === 'default_ci' && x.comp === j)]
  .find((v) => v && v.ci && !v.ci.includes(null) && v.lb_sign === '' && v.ub_sign === '>') || null;
const Q95 = 3.841458820694124;
test('fixture provenance: metafor 4.8.0 over the pinned inputs, both methods for every case', () => {
  const p = fixture.provenance;
  assert.equal(p.metafor, '4.8.0');
  // The page itself is not pinned: any edit to it would fail here. The fits below compare its data with R's.
  // The pinned tiny CSV was hashed with CRLF; Git can check out the same text
  // with LF. Accept only that line-ending difference, not changes to the data.
  for (const [k, s] of Object.entries(sources).filter(([, s]) => !s.endsWith('index.html'))) {
    const raw = read(s), lf = raw.replace(/\r\n/g, '\n');
    const hashes = [raw, lf, lf.replace(/\n/g, '\r\n')].map(text => crypto.createHash('md5').update(text).digest('hex'));
    assert.ok(hashes.includes(p.sources[k].md5), `${s} changed since the R reference was made`);
  }
  assert.equal(fixture.cases.length, all.length * 2);
  assert.ok(all.filter((c) => c.id.startsWith('dat.')).length >= 8, 'at least eight real metadat datasets');
});

test('the app refuses only where a component is not identifiable (R fixes it to 0 instead)', () => {
  const refused = [];
  for (const c of all) { try { L.fit(c.rows); } catch (e) { refused.push(c.id); assert.match(e.message, /identifiable/); } }
  assert.deepEqual(refused, ['rpar.single_cluster']);
  const r = fixture.cases.find((c) => c.id === 'rpar.single_cluster' && c.method === 'ML');
  assert.match(r.warnings.join(' '), /Single-level factor/);
});

const usable = fitted.filter((c) => c.id !== 'rpar.single_cluster');

// (1) The likelihoods are metafor's: at R's own estimates, the app's ML/REML log-likelihood equals R's.
test('ML and REML log-likelihoods equal metafor\'s at R\'s estimates (1e-9)', () => {
  for (const c of usable) {
    const e = L.evaluate(byId.get(c.id).rows, c.sigma2[0], c.sigma2[1], c.method);
    near(e.ll, c.fitstats[0], 1e-9, `${c.id} ${c.method} logLik at R's sigma2`);
  }
});

// (2) The app's maximum is never below R's, and they agree. nlminb with rel.tol 1e-12 stops on the objective,
// so R's variance estimates are fixed only to about the square root of that near flat optima; the fit
// statistics are compared to 1e-8 and the variance estimates relative to the data's variance scale.
test('estimates, SE, z test and fit statistics (logLik, deviance, AIC, BIC, AICc) match rma.mv', () => {
  for (const c of usable) {
    const a = fitOf(c), tag = `${c.id} ${c.method}`;
    assert.ok(a.fitStats.logLik >= c.fitstats[0] - 1e-9, `${tag}: R found a higher likelihood (${c.fitstats[0]} > ${a.fitStats.logLik})`);
    assert.equal(a.fitStats.parms, c.parms);
    ['logLik', 'deviance', 'AIC', 'BIC', 'AICc'].forEach((k, i) => near(a.fitStats[k], c.fitstats[i], 1e-8, `${tag} ${k}`));
    // Where tight nlminb stopped and R used its default control (rel.tol 1e-10), R's optimum is looser: 10x.
    const t = c.ctl === 'tight' ? 1 : 10;
    near(a.sigma2Between / scale(c), c.sigma2[0] / scale(c), t * TOL.sigma2, `${tag} sigma2 between`);
    near(a.sigma2Within / scale(c), c.sigma2[1] / scale(c), t * TOL.sigma2, `${tag} sigma2 within`);
    near(a.estimate, c.beta[0], t * TOL.beta * Math.sqrt(scale(c)), `${tag} estimate`);
    near(a.se, c.se[0], t * TOL.beta * Math.sqrt(scale(c)), `${tag} se`);
    near(a.p, c.pval[0], t * TOL.beta, `${tag} p (z)`);
    near(a.ciLower, c.ci[0], t * TOL.beta * Math.sqrt(scale(c)), `${tag} ci.lb`);
    near(a.ciUpper, c.ci[1], t * TOL.beta * Math.sqrt(scale(c)), `${tag} ci.ub`);
    near(a.I2.between, c.I2[0], t * TOL.sigma2, `${tag} I2 level 3`);
    near(a.I2.within, c.I2[1], t * TOL.sigma2, `${tag} I2 level 2`);
  }
});

test('t tests: dfs "residual" and "contain" give R\'s df exactly, and its t, p and CI', () => {
  for (const c of usable) for (const d of ['residual', 'contain']) {
    const a = fitOf(c, 't-' + d), r = c['t_' + d], tag = `${c.id} ${c.method} ${d}`, t = c.ctl === 'tight' ? 1 : 10;
    assert.equal(a.df, r.ddf[0], `${tag} df`);
    near(a.statistic, r.tval[0], t * TOL.beta, `${tag} t`);
    near(a.p, r.pval[0], t * TOL.beta, `${tag} p`);
    near(a.ciLower, r.ci[0], t * TOL.beta * Math.sqrt(scale(c)), `${tag} ci.lb`);
    near(a.ciUpper, r.ci[1], t * TOL.beta * Math.sqrt(scale(c)), `${tag} ci.ub`);
  }
});

// Every nonzero profile limit the app reports is a root by R's own likelihood: R refits the model with that
// component fixed at the limit, and -2 (logLik(fixed) - logLik(full)) equals qchisq(0.95, 1).
test('R confirms every nonzero profile limit: its profile statistic there is qchisq(.95, 1)', () => {
  let n = 0;
  for (const c of usable) ['between', 'within'].forEach((k, j) => {
    const a = fitOf(c)[k], tag = `${c.id} ${c.method} ${k}`;
    for (const [which, x] of [['lower', a.lower], ['upper', a.upper]]) {
      if (x === 0) continue;
      assert.ok(x !== null, `${tag} ${which} not reached`);
      const v = (c.verify || []).find((e) => e.type === 'stat' && e.comp === j + 1 && rel(e.value[0], x) <= 1e-9);
      assert.ok(v && !v.error, `${tag} ${which} = ${x}: no R statistic (${v && v.error})`);
      assert.ok(Math.abs(v.stat[0] - Q95) <= 1e-6, `${tag} ${which}: R's profile statistic at ${x} is ${v.stat[0]}`);
      n++;
    }
  });
  assert.ok(n >= usable.length, `${n} limits verified`);
});

test('profile-likelihood CIs of both variance components match confint.rma.mv', () => {
  let n = 0;
  for (const c of usable) ['between', 'within'].forEach((k, j) => {
    const a = fitOf(c)[k], tag = `${c.id} ${c.method} ${k}`;
    // The lower limit is 0 exactly when the profile statistic at 0 (anova's LRT) is below the cutoff.
    assert.equal(a.lower === 0, c['vc' + (j + 1)].LRT[0] < Q95, `${tag}: lower limit 0 iff R's LRT < cutoff`);
    const r = rInterval(c, j + 1), above = rAbove(c, j + 1);
    if (r) {
      if (r.ci[1] === 0) assert.equal(a.lower, 0, `${tag}: R's lower limit is 0`);
      else near(a.lower / scale(c), r.ci[1] / scale(c), TOL.ci, `${tag} ci.lb`);
      near(a.upper / scale(c), r.ci[2] / scale(c), TOL.ci, `${tag} ci.ub`);
      assert.ok(!a.beyondRBound, `${tag}: inside R's default search range`);
      n++;
    } else if (above) {
      // R prints ">vc.max": the app's limit lies beyond it (and is confirmed by R's statistic above).
      assert.ok(a.upper > above.ci[2], `${tag}: R prints ">${above.ci[2]}", app ${a.upper}`);
      if (rel(above.ci[2], above.ci[0] <= Math.sqrt(2.220446049250313e-16) ? 10 : Math.max(10, 100 * above.ci[0])) < 1e-12) assert.ok(a.beyondRBound, `${tag} beyondRBound`);
    }
  });
  assert.ok(n >= 0.8 * 2 * usable.length, `${n} intervals compared`);
});

test('likelihood-ratio tests of each component against 0 match anova(full, reduced)', () => {
  for (const c of usable) ['between', 'within'].forEach((k, j) => {
    const a = fitOf(c)[k], v = c['vc' + (j + 1)], tag = `${c.id} ${c.method} ${k}`;
    assert.ok(v.LRT, `${tag}: R LRT failed: ${v.lrt_error}`);
    near(a.llReduced, v.ll0[0], 1e-8, `${tag} reduced logLik`);
    near(fitOf(c).reduced[j].AIC, v.fitstats0[2], 1e-8, `${tag} reduced AIC`);
    near(fitOf(c).reduced[j].BIC, v.fitstats0[3], 1e-8, `${tag} reduced BIC`);
    assert.ok(Math.abs(a.lrt - v.LRT[0]) <= 2e-8 * Math.max(1, v.LRT[0]), `${tag} LRT: app ${a.lrt} vs R ${v.LRT[0]}`);
    // A p-value at LRT ~ 0 moves like sqrt(LRT): compare it where the statistic is not numerical noise.
    if (v.LRT[0] > 1e-6) near(a.pLRT, v.lrt_pval[0], 1e-7, `${tag} p`); else assert.ok(a.pLRT > 0.999 && v.lrt_pval[0] > 0.99, `${tag} p ~ 1`);
    assert.equal(a.pMixture, a.lrt > 0 ? a.pLRT / 2 : 1);
  });
});

// The page's REML table (shared/multilevel-reml.js, Nelder-Mead) and this panel's REML fit are the same model.
// Every quantity agrees to 1e-6 relative to the data's scale on every case; on the page's example, the numbers
// the REML table displays are identical strings.
test('REML equals the page\'s existing REML table', () => {
  for (const c of all.filter((x) => x.id !== 'rpar.single_cluster')) {
    const a = L.fit(c.rows, { method: 'REML' }), e = REML.fit(c.rows), s = Math.max(1, ...c.rows.map((r) => r.v));
    near(a.estimate / Math.sqrt(s), e.mu / Math.sqrt(s), 1e-6, `${c.id} mu`);
    near(a.se / Math.sqrt(s), e.se / Math.sqrt(s), 1e-6, `${c.id} se`);
    near(a.sigma2Between / s, e.sigma2Between / s, 1e-6, `${c.id} sigma2 between`);
    near(a.sigma2Within / s, e.sigma2Within / s, 1e-6, `${c.id} sigma2 within`);
    near(a.fitStats.logLik, e.logLik, 1e-9, `${c.id} logLik`);
    assert.ok(a.fitStats.logLik >= e.logLik - 1e-12, `${c.id}: the REML table found a higher likelihood`);
  }
  const ex = byId.get('page.example'), a = L.fit(ex.rows, { method: 'REML' }), e = REML.fit(ex.rows);
  const shown = (r) => [r[0].toFixed(3), r[1].toFixed(3), r[2].toFixed(3), r[3].toFixed(3), r[4].toFixed(4), r[5].toFixed(4), r[6].toFixed(3)];
  assert.deepEqual(shown([a.estimate, a.se, a.ciLower, a.ciUpper, a.sigma2Between, a.sigma2Within, a.fitStats.logLik]),
    shown([e.mu, e.se, e.ciLo, e.ciHi, e.sigma2Between, e.sigma2Within, e.logLik]));
});

test('chi-square(1) and normal tails are accurate to double precision', () => {
  // R 4.5.1 (fixture.tails): pchisq(x, 1, lower.tail = FALSE) and 2 * pnorm(-z), printed with %.17g.
  const { pchisq1_upper: c, two_pnorm_neg: n } = fixture.tails;
  assert.equal(c.p.length, c.x.length); assert.equal(n.p.length, n.z.length);
  c.x.forEach((x, i) => near(L.pchisq1Upper(x) / c.p[i], 1, 1e-13, `pchisq(${x})`));
  n.z.forEach((z, i) => near(L.erfc(z / Math.SQRT2) / n.p[i], 1, 1e-13, `2*pnorm(-${z})`));
});

test('CSV carries every reported quantity at full precision; the R call reproduces the fit', () => {
  const ex = byId.get('page.example'), r = L.fit(ex.rows, { method: 'ML', test: 't-contain' });
  const lines = L.csv(r).trim().split('\n');
  assert.equal(lines[0], 'method,test,quantity,label,value');
  assert.equal(lines.length - 1, L.quantities(r).length);
  const est = lines.find((l) => l.startsWith('ML,t-contain,estimate,'));
  assert.equal(Number(est.split(',').pop()), r.estimate);
  const code = L.rCall(ex.rows, r);
  assert.match(code, /rma\.mv\(yi, vi, random = ~ 1 \| study\/es_id, data = dat, method = "ML", test = "t", dfs = "contain"\)/);
  assert.match(code, /sigma2 = c\(0, NA\)/); assert.match(code, /confint\(res\)/);
});
