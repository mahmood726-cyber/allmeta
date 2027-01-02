// mixmeta 1.2.2 bug-bench, lane "uni": pin tests for fault classes the univariate and dose-response engines
// do not show on the tested inputs. Each test states the mixmeta fault it guards against and checks the engine
// against a calculation written out here, not against the engine itself. Register:
// r-package-bug-registers/mixmeta_register.csv (classes A, C, E, F, G, H).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const MC = require(path.join(root, 'shared/ma-core.js')); globalThis.AlmMaCore = MC;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);

// BCG vaccine trials (metafor dat.bcg, log risk ratio and variance from escalc), as used in the register.
const y = [-0.889311333920205, -1.58538865720143, -1.3480731482996899, -1.44155119002131, -0.217547322211296, -0.78611558581886398, -1.62089822359839, 0.0119523335238405, -0.46941764873814901, -1.37134480347278, -0.33935882833839098, 0.44591340057137901, -0.017313948216879801];
const v = [0.325584765003961, 0.19458112139814401, 0.415367965367965, 0.020010031902247601, 0.051210172169630898, 0.00690561845590876, 0.223017247572315, 0.0039615792978177303, 0.056434210463249, 0.073024793613028896, 0.012412213971559701, 0.53250584520015298, 0.071404659683986293];
const ablat = [44, 55, 42, 52, 13, 44, 19, 13, 27, 42, 18, 33, 33], year = [1948, 1949, 1960, 1977, 1973, 1953, 1973, 1980, 1968, 1961, 1974, 1969, 1976];

let seed = 4242; const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const rnorm = () => { let u = 0; while (u === 0) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd()); };

// ---- Class A (register rows 1-3: a variance reported as converged below the maximum) ------------------
test('class A: ma-core REML and ML tau2 are at the maximum of the likelihood on 300 simulated data sets', () => {
  const ll = (yy, vv, t, reml) => { let sw = 0, swy = 0, ld = 0; for (let i = 0; i < yy.length; i++) { const w = 1 / (vv[i] + t); sw += w; swy += w * yy[i]; ld += Math.log(vv[i] + t); } const mu = swy / sw; let q = 0; for (let i = 0; i < yy.length; i++) q += (yy[i] - mu) ** 2 / (vv[i] + t); return -0.5 * (ld + q + (reml ? Math.log(sw) : 0)); };
  let worst = 0, boundary = 0;
  for (let s = 0; s < 300; s++) {
    const k = 2 + Math.floor(rnd() * 14), tau = [0, 0, 0.05, 0.3, 1][Math.floor(rnd() * 5)], sc = Math.pow(10, Math.floor(rnd() * 7) - 3), vv = [], yy = [];
    for (let i = 0; i < k; i++) { const vi = (0.01 + rnd() * 0.5) * (rnd() < 0.15 ? 30 : 1); vv.push(vi * sc * sc); yy.push((0.3 + tau * rnorm() + Math.sqrt(vi) * rnorm()) * sc); }
    for (const m of ['REML', 'ML']) {
      const reml = m === 'REML', t = MC['tau2' + m](yy, vv), at = ll(yy, vv, t, reml); if (t === 0) boundary++;
      const span = Math.max(...yy) - Math.min(...yy), hi = 10 * (span * span + Math.max(...vv)); let best = ll(yy, vv, 0, reml);
      for (let i = 1; i <= 2000; i++) best = Math.max(best, ll(yy, vv, hi * Math.pow(i / 2000, 4), reml));
      worst = Math.max(worst, best - at);
    }
  }
  assert.ok(worst < 1e-9, 'a grid value of tau2 has a log-likelihood higher by ' + worst);
  assert.ok(boundary > 50, 'the simulation should include fits on the boundary, got ' + boundary);
});

// ---- Class C (register rows 5-7: BLUP standard errors too large; BCG trial 8: 0.0626 correct, mixmeta 0.190)
test('class C: personalised-te shrunken standard errors on BCG equal the conditional formula (trial 8: 0.0626, not 0.190)', () => {
  const PT = require(path.join(root, 'shared/personalised-te.js'));
  const r = PT.fit(y.map((yi, i) => ({ study: 's' + (i + 1), subgroup: 'g' + (i + 1), yi, vi: v[i] })));
  const t = r.sigma2_between, sw = v.reduce((a, x) => a + 1 / (x + t), 0);
  near(t, 0.3180685, 2e-6, 'Paule-Mandel tau2');
  // the Paule-Mandel equation holds at the reported tau2
  const mu = v.reduce((a, x, i) => a + y[i] / (x + t), 0) / sw;
  near(v.reduce((a, x, i) => a + (y[i] - mu) ** 2 / (x + t), 0), y.length - 1, 1e-6, 'generalised Q at tau2');
  y.forEach((_, i) => { const l = t / (t + v[i]); near(r.subgroups['g' + (i + 1)].se_shrunk, Math.sqrt(l * v[i] + (1 - l) ** 2 / sw), 1e-8, 'SE of trial ' + (i + 1)); });
  near(r.subgroups.g8.se_shrunk, 0.0625923, 1e-6, 'trial 8');
});

test('class C: everything-model study effects on BCG equal the ML best linear unbiased predictions', () => {
  const EM = require(path.join(root, 'shared/everything-model.js'));
  const e = EM.fit(y.map((yi, i) => ({ study: 's' + (i + 1), time: 't1', outcome: 'o1', yi, vi: v[i] })));
  near(e.tau2_delta, 0.28002813727, 1e-8, 'ML tau2 (metafor ML: 0.2800)');
  const t = e.tau2_delta, sw = v.reduce((a, x) => a + 1 / (x + t), 0), mu = v.reduce((a, x, i) => a + y[i] / (x + t), 0) / sw;
  near(e.mu.o1.estimate, mu, 1e-9, 'pooled mean');
  y.forEach((yi, i) => near(e.delta['s' + (i + 1)].estimate, t / (t + v[i]) * (yi - mu), 1e-7, 'study effect ' + (i + 1)));
});

// ---- Class E (register rows on Q and I2 ignoring an offset) ---------------------------------------------
test('class E: rate-glmm heterogeneity statistics do not depend on the unit of person-time (the offset is used)', () => {
  const RG = require(path.join(root, 'shared/rate-glmm.js'));
  const x = [9, 8, 3, 3, 4, 13, 2, 11, 30, 6], tm = [413, 263, 487, 2000, 1500, 900, 120, 650, 4000, 333];
  const a = RG.single(x, tm), b = RG.single(x, tm.map((q) => q / 1000)), c = RG.single(x, tm.map((q) => q * 1e6));
  near(a.QE.Wald, 42.6212, 1e-3, 'Wald Q'); near(a.QE.LRT, 52.1592, 1e-3, 'LRT');
  // Q written out: weighted sum of squares of the log rates (log(x/t)) with variance 1/x
  const lr = x.map((xi, i) => Math.log(xi / tm[i])), w = x, m = lr.reduce((s, q, i) => s + w[i] * q, 0) / w.reduce((s, q) => s + q, 0);
  near(a.QE.Wald, lr.reduce((s, q, i) => s + w[i] * (q - m) ** 2, 0), 1e-8, 'Q by hand');
  for (const o of [b, c]) { near(o.QE.Wald, a.QE.Wald, 1e-7, 'Wald Q, other unit'); near(o.QE.LRT, a.QE.LRT, 1e-6, 'LRT, other unit'); near(o.I2, a.I2, 1e-5, 'I2, other unit'); near(o.tau2, a.tau2, 1e-6, 'tau2, other unit'); }
});

// ---- Class F (register rows on simulation and bootstrap: centred on the data, order dependent) ---------
test('class F: the bootstrap prediction interval (pima) is centred on the pooled mean and does not depend on row order', () => {
  const P = require(path.join(root, 'shared/pima.js')), se = v.map(Math.sqrt);
  const r = P.pima(y, se, { method: 'boot', B: 5000, seed: 3141592 });
  near((r.lpi + r.upi) / 2, r.muhat, 0.05, 'interval midpoint against the pooled mean');
  const idx = y.map((_, i) => i).sort((a, b) => y[a] - y[b]);
  const s = P.pima(idx.map((i) => y[i]), idx.map((i) => se[i]), { method: 'boot', B: 5000, seed: 3141592 });
  near(s.lpi, r.lpi, 1e-12, 'lower limit, rows sorted'); near(s.upi, r.upi, 1e-12, 'upper limit, rows sorted');
});

// ---- Class G (register rows on BIC and likelihood-ratio tests) -----------------------------------------
test('class G: multimodel BIC uses log(k) and the likelihood-ratio statistic is 2 x the gain (BCG, ML, absolute latitude)', () => {
  const MM = require(path.join(root, 'meta-regression/multimodel.js'));
  const r = MM.allSubsets({ y, v, names: ['ablat', 'year'], cols: [ablat, year] }, { method: 'ML', crit: 'AIC' });
  const by = (terms) => r.models.find((m) => m.terms.join('+') === terms);
  const m0 = by(''), m1 = by('ablat');
  near(m1.AIC, 21.37133, 1e-5, 'AIC'); near(m1.BIC, 23.06618, 1e-5, 'BIC');
  near(m1.BIC, -2 * m1.ll + m1.df * Math.log(13), 1e-9, 'BIC = -2 logLik + df log(13)');
  near(m1.AIC, -2 * m1.ll + 2 * m1.df, 1e-9, 'AIC = -2 logLik + 2 df');
  near(2 * (m1.ll - m0.ll), 9.95882, 1e-5, 'likelihood-ratio statistic');
});

// ---- Class A, dose-response: reference fits that R reports as converged below the maximum --------------
test('class A, dose-response: the default fit reproduces dosresmeta (also where that is below the maximum) and the polished fit is higher', () => {
  const DR = require(path.join(root, 'shared/dose-response.js'));
  const ref = JSON.parse(readFileSync(path.join(root, 'dose-response-ma/validate/corpus/reference.json'), 'utf8'));
  const studiesOf = (ds) => { const by = new Map(); for (const x of ds.rows) { if (!by.has(x.id)) by.set(x.id, { id: x.id, rows: [], mod: x.mod }); by.get(x.id).rows.push(x); } return [...by.values()].filter((s) => !(ds.excluded_ids || []).includes(s.id)); };
  // [data set, model, method, dosresmeta log-likelihood (converged = TRUE), maximum found by independent multi-start]
  for (const [name, model, method, rLL, best] of [['alcohol_esoph', 'quadratic', 'ml', 115.04962, 118.36114], ['red_bc', 'quadratic', 'ml', 101.28247, 103.33567], ['alcohol_esoph', 'quadratic', 'reml', 104.78555, 105.59983]]) {
    const ds = ref.datasets.find((d) => d.dataset === name), f = ds.fits.find((q) => q.model === model && q.covariance === 'gl' && q.proc === '2stage' && q.method === method && !q.mod);
    assert.ok(f && f.ok && f.converged, name + ': reference fit');
    near(f.logLik, rLL, 1e-5, name + ' stored dosresmeta log-likelihood');
    const o = { model, covariance: 'gl', proc: '2stage', method }, st = studiesOf(ds);
    near(DR.fitDR(st, o).logLik, rLL, 1e-4, name + ' ' + method + ' default fit against dosresmeta');
    near(DR.fitDR(st, Object.assign({ polish: true }, o)).logLik, best, 1e-4, name + ' ' + method + ' polished fit against the multi-start maximum');
  }
});
