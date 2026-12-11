'use strict';
// Bivariate meta-regression with study-level moderators (multivariate-ma/metareg.js + metareg-ui.js) against
// mvmeta 1.0.3 (cross-checked with mixmeta 1.2.2): fixtures from metareg-reference.R -> metareg-reference.json.
// Tolerances: coefficients within 1e-6 x max(1, |ref|, SE); SEs, Psi within 1e-6 x max(1, |ref|); logLik, AIC, BIC
// within 1e-8 absolute; Q, I^2 within 1e-9 relative; Wald chi-square within 1e-6 relative; p within 1e-6 absolute.
// One documented exception: berkey98 ~ pubyear by REML (an uncentred calendar year makes the REML surface flat in the
// coefficients; mvmeta and mixmeta themselves differ by 2.4e-6 there) uses 1e-5 for coefficients and SEs, with the
// log-likelihood still within 1e-8.
// bimodal6 ~ x1 (REML, ML) has one local optimum on each correlation face; the reference is mvmeta's best over six
// starts. Its rho = +/-1 ridge is flat (mvmeta and mixmeta differ by 7.6e-6 in the coefficients, 4e-6 relative in Psi),
// so coefficients, SEs, Psi and Wald use 3e-5 there; the log-likelihood is still within 1e-8.
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const M = require('../metareg.js');
const ref = JSON.parse(fs.readFileSync(path.join(__dirname, 'metareg-reference.json'), 'utf8'));
const near = (a, b, tol, what) => assert.ok(typeof a === 'number' && Math.abs(a - b) <= tol, what + ': ' + a + ' vs ' + b + ' (tol ' + tol + ')');
const rel = (a, b, tol, what) => near(a, b, tol * Math.max(1, Math.abs(b)), what);
const BOUNDARY = new Set(['berkey98~npat REML', 'berkey98~npat ML', 'sim15~x1+x2 REML', 'sim15~x1+x2 ML', 'bimodal6~x1 REML', 'bimodal6~x1 ML']);
// Only this fit sees two distinct optima among the page's starts (the REML rho = -1 optimum mvmeta stops at is not reached).
const MULTIMODAL = new Set(['bimodal6~x1 ML']);
const LOOSE = { 'berkey98~pubyear REML': 1e-5, 'bimodal6~x1 REML': 3e-5, 'bimodal6~x1 ML': 3e-5 };

for (const c of ref.cases) {
  const id = c.id + ' ' + c.method;
  test('matches mvmeta: ' + id, () => {
    const r = M.fit({ y: c.y, S: c.S, X: c.X, names: c.moderators }, { method: c.method });
    assert.equal(r.status, 'ok', r.reason);
    const loose = LOOSE[id] || 1e-6, flat = /^bimodal6/.test(id) ? loose : 1e-6;
    r.beta.forEach((b, m) => near(b, c.coef[m], loose * Math.max(1, Math.abs(c.coef[m]), c.se[m]), id + ' coef ' + m));
    r.coef.forEach((x, m) => { rel(x.se, c.se[m], loose, id + ' se ' + m); rel(x.z, c.z[m], loose, id + ' z ' + m); near(x.p, c.p[m], flat, id + ' p ' + m); });
    [0, 1].forEach(a => [0, 1].forEach(b => rel(r.Psi[a][b], c.Psi[a][b], flat, id + ' Psi' + a + b)));
    near(r.logLik, c.logLik[0], 1e-8, id + ' logLik'); near(r.logLikMixmeta, c.logLikMixmeta[0], 1e-8, id + ' logLik mixmeta');
    near(r.AIC, c.AIC[0], 1e-8, id + ' AIC'); near(r.BIC, c.BIC[0], 1e-8, id + ' BIC');
    const Q = [r.het.Q, r.het.perOutcome[0].Q, r.het.perOutcome[1].Q], df = [r.het.df, r.het.perOutcome[0].df, r.het.perOutcome[1].df];
    Q.forEach((q, j) => rel(q, c.Q[j], 1e-9, id + ' Q' + j)); assert.deepEqual(df, c.Qdf);
    near(r.het.p, c.Qp[0], 1e-9, id + ' Q p'); rel(r.het.I2, c.I2[0], 1e-9, id + ' I2');
    [[r.wald.all, c.waldMods], [r.wald.outcome1, c.waldMods1], [r.wald.outcome2, c.waldMods2]].forEach(([w, e], j) => {
      rel(w.chi2, e[0], flat, id + ' Wald ' + j); assert.equal(w.df, e[1]); near(w.p, e[2], flat, id + ' Wald p ' + j);
    });
    assert.equal(r.converged, true, id + ' converged');
    assert.equal(r.warnings.some(w => /boundary/.test(w)), BOUNDARY.has(id), id + ' boundary warning');
    assert.equal(r.warnings.some(w => /more than one local optimum/.test(w)), MULTIMODAL.has(id), id + ' multimodal warning');
  });
}

// Fail-first for the multistart: on bimodal6 ~ x1 by ML the earlier starts (all in one region) stopped at the local
// optimum on the rho = +1 face, logLik -59.7467, 0.454 below mvmeta's -59.2924 at rho = -1.
test('multistart reaches the global ML optimum where a single-region start stops at a local one', () => {
  const c = ref.cases.find(x => x.id === 'bimodal6~x1' && x.method === 'ML');
  const r = M.fit({ y: c.y, S: c.S, X: c.X }, { method: 'ML' });
  assert.ok(r.logLik >= c.logLik[0] - 1e-8, 'page logLik ' + r.logLik + ' is below mvmeta ' + c.logLik[0]);
  assert.ok(r.rho < -0.999, 'rho ' + r.rho);
  const w = r.warnings.find(s => /more than one local optimum/.test(s));
  assert.match(w || '', /differences up to 0\.454/);
  // REML: mvmeta's default start stops at the lower optimum (rho = -1); the page reaches the global one at rho = +1.
  const cr = ref.cases.find(x => x.id === 'bimodal6~x1' && x.method === 'REML');
  const rr = M.fit({ y: cr.y, S: cr.S, X: cr.X }, { method: 'REML' });
  assert.ok(rr.logLik > cr.logLikDefaultStart[0] + 0.7 && Math.abs(rr.logLik - cr.logLik[0]) < 1e-8 && rr.rho > 0.999);
});

const B = ref.cases.find(c => c.id === 'berkey98~pubyear' && c.method === 'REML');
test('refuses non-identifiable fits instead of returning numbers', () => {
  const base = { y: B.y, S: B.S };
  assert.match(M.fit({ ...base, X: B.X.map(x => [x[0], 2 * x[0] + 1]) }).reason, /collinear/);
  assert.match(M.fit({ ...base, X: B.X.map(() => [3]) }).reason, /collinear|constant/);
  // 3 moderators: 10 observations, 8 coefficients, 3 covariance parameters
  const X3 = B.X.map((x, i) => [x[0], [14, 15, 78, 89, 16][i], [1, 0, 0, 1, 1][i]]);
  assert.match(M.fit({ ...base, X: X3 }, { method: 'REML' }).reason, /Too few studies/);
  assert.equal(M.fit({ ...base, X: X3 }, { method: 'FIXED' }).status, 'ok');
  assert.match(M.fit({ ...base, X: B.X }, { level: 100 }).reason, /Confidence level/);
  assert.match(M.fit({ ...base, X: B.X.map((x, i) => i === 2 ? [NaN] : x) }).reason, /finite/);
  assert.match(M.fit({ y: B.y, S: B.S.map((s, i) => i === 0 ? [0.01, 0.02, 0.01] : s), X: B.X }).reason, /positive definite/);
  assert.match(M.fit({ ...base, X: B.X.map(() => []) }).reason, /at least one moderator/);
});

test('confidence level changes only the intervals', () => {
  const a = M.fit({ y: B.y, S: B.S, X: B.X }, { level: 95 }), b = M.fit({ y: B.y, S: B.S, X: B.X }, { level: 90 });
  assert.deepEqual(a.beta, b.beta);
  const c0 = b.coef[1]; near(c0.hi - c0.est, 1.6448536269514722 * c0.se, 1e-9, '90% half-width');
});

test('R script reproduces the call', () => {
  const s = M.rScript({ y: B.y, S: B.S, X: B.X, names: ['pubyear'] }, { method: 'REML' }, ['PD', 'AL']);
  assert.match(s, /mvmeta\(cbind\(y1, y2\) ~ x1, S = dat\[, c\("v1", "c12", "v2"\)\], data = dat, method = "reml"/);
  assert.match(s, /x1 = c\(1983, 1982, 1979, 1987, 1988\)/);
});

// Page panel: loads the page's own scripts (tests/page-harness.cjs), then this panel's two files into the same window.
test('page panel fits the Berkey example, matches by label, refuses missing studies and clears on data change', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /<script src="metareg\.js"><\/script>\s*<script src="metareg-ui\.js"><\/script>/);
  for (const id of ['mr-data', 'mr-method', 'mr-level', 'mr-run', 'mr-coef-body', 'mr-psi-body', 'mr-tests-body', 'mr-fit-body', 'mr-dl-r']) assert.match(html, new RegExp('id="' + id + '"'));
  const { w, d } = require('./page-harness.cjs').page();
  d.querySelectorAll = () => []; // the harness document has no selector engine; the level labels are cosmetic
  const ctx = vm.createContext({ window: w, document: d, Blob, console });
  for (const f of ['metareg.js', 'metareg-ui.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx);
  // Rows in a different order from the studies, plus a row for a study that is not in the data.
  d.getElementById('mr-data').value = 'label, pubyear\nTrial 5, 1988\nTrial 1, 1983\nTrial 2, 1982\nTrial 3, 1979\nTrial 4, 1987\nOther, 2000';
  d.getElementById('mr-method').value = 'REML';
  d.getElementById('mr-run').click();
  const r = w._almLastMvMetareg();
  assert.ok(r, d.getElementById('mr-status').textContent);
  r.beta.forEach((b, m) => near(b, B.coef[m], 1e-5 * Math.max(1, Math.abs(B.coef[m]), B.se[m]), 'page coef ' + m));
  assert.equal(JSON.stringify(r.names), '["(Intercept)","pubyear"]');
  assert.equal(JSON.stringify(r.unusedModeratorRows), '["Other"]');
  assert.match(d.getElementById('mr-warn').textContent, /Other/);
  assert.equal(d.getElementById('mr-coef-body').children.length, 4);
  d.getElementById('f-data').dispatch('input');
  assert.equal(w._almLastMvMetareg(), null);
  assert.match(d.getElementById('mr-status').textContent, /Inputs changed/);
  d.getElementById('mr-data').value = 'Trial 1, 1983\nTrial 2, 1982';
  d.getElementById('mr-run').click();
  assert.equal(w._almLastMvMetareg(), null);
  assert.match(d.getElementById('mr-status').textContent, /No moderator row for studies "Trial 3", "Trial 4", "Trial 5"/);
  d.getElementById('mr-data').value = 'Trial 1, 1983\nTrial 2, n/a';
  d.getElementById('mr-run').click();
  assert.match(d.getElementById('mr-status').textContent, /line 2 \(Trial 2\): every moderator value must be a number/);
});

test('outcomes on very different scales give the same fit, with no false "vanishing gradient" warning', () => {
  const y = [[1.2, 14], [2.5, 31], [0.4, -6], [3.1, 52], [1.8, 12], [0.9, 25], [2.2, 18], [-0.3, 7]];
  const v1 = [0.16, 0.25, 0.09, 0.36, 0.2, 0.16, 0.3, 0.25], v2 = [16, 25, 36, 49, 20, 30, 25, 36], X = [1, 3, 2, 5, 4, 2, 6, 3].map(x => [x]);
  const run = (b) => M.fit({ y: y.map(v => [v[0], v[1] * b]), S: v1.map((v, i) => [v, 0.4 * Math.sqrt(v * v2[i]) * b, v2[i] * b * b]), X }, { method: 'REML' });
  const a = run(1), c = run(0.1);
  [a, c].forEach(r => { assert.equal(r.converged, true); assert.ok(!/vanishing/.test(r.warnings.join())); });
  a.coef.forEach((x, m) => near(x.z, c.coef[m].z, 1e-7, 'z ' + m));
});
