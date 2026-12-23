'use strict';
// The downloaded mvmeta script must run when the page's between-study covariance Psi is on the boundary (singular:
// correlation +/-1 or a zero variance - the usual outcome with few studies). mvmeta refuses a starting value that is
// not positive definite (checkPD, then chol), so a script that hands it the page's boundary Psi as initPsi stops with an
// R error before fitting (berkey98 ~ npat REML, sim15 ~ x1 + x2 REML and ML in metareg-reference.json).
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const M = require('../metareg.js');
const cases = require('./metareg-reference.json').cases;
const pick = (id, method) => { const c = cases.find((c) => c.id === id && c.method === method); return { ref: c, data: { y: c.y, S: c.S, X: c.X, names: c.moderators } }; };
const BOUNDARY = [['berkey98~npat', 'REML'], ['sim15~x1+x2', 'REML'], ['sim15~x1+x2', 'ML']];

function script(id, method) {
  const { data } = pick(id, method), r = M.fit(data, { method, level: 95 });
  assert.equal(r.status, 'ok');
  return { r, s: M.rScript(data, { method, level: 95, Psi: r.Psi, logLik: r.logLik, beta: r.beta }, ['o1', 'o2']) };
}
// The matrix the script passes to mvmeta as initPsi (column-major), and its smallest eigenvalue relative to the largest.
function initPsi(s) {
  const m = /initPsi = matrix\(c\(([^)]*)\), 2\)/.exec(s);
  assert.ok(m, 'the script passes initPsi');
  const v = m[1].split(',').map(Number);
  assert.equal(v.length, 4); v.forEach((x) => assert.ok(Number.isFinite(x), 'initPsi entry ' + x));
  return v;
}
function relMinEig(v) {
  const a = v[0], b = (v[1] + v[2]) / 2, d = v[3], h = Math.sqrt((a - d) * (a - d) / 4 + b * b);
  return ((a + d) / 2 - h) / ((a + d) / 2 + h);
}

for (const [id, method] of BOUNDARY) {
  test(`${id} ${method}: the initPsi in the script is positive definite (mvmeta refuses anything else)`, () => {
    const { r, s } = script(id, method), v = initPsi(s);
    assert.ok(r.warnings.some((w) => /boundary/.test(w)), 'the page flags this fit as on the boundary');
    assert.equal(v[1], v[2], 'symmetric');
    assert.ok(v[0] > 0 && v[3] > 0, `variances ${v[0]}, ${v[3]}`);
    // well clear of the rounding that decides checkPD (eigen values < 0) and chol
    assert.ok(relMinEig(v) > 1e-9, `smallest/largest eigenvalue of initPsi is ${relMinEig(v)}: not positive definite`);
    // only the start moves: it stays next to the page's Psi
    [r.Psi[0][0], r.Psi[1][0], r.Psi[0][1], r.Psi[1][1]].forEach((p, i) => assert.ok(Math.abs(v[i] - p) <= 1e-4 * Math.max(r.Psi[0][0], r.Psi[1][1]), `initPsi[${i}] ${v[i]} vs page ${p}`));
  });
}

test('a page Psi of exactly zero still gives a positive definite start', () => {
  const { data } = pick('berkey98~npat', 'REML');
  const v = initPsi(M.rScript(data, { method: 'REML', level: 95, Psi: [[0, 0], [0, 0]] }, ['o1', 'o2']));
  assert.ok(v[0] > 0 && v[3] > 0 && relMinEig(v) > 1e-9, 'start ' + v);
});

test('an interior Psi is passed to mvmeta unchanged', () => {
  const { r, s } = script('berkey98~pubyear', 'REML'), v = initPsi(s);
  assert.deepEqual(v, [r.Psi[0][0], r.Psi[1][0], r.Psi[0][1], r.Psi[1][1]]);
  assert.match(s, /page_boundary <- FALSE/);
});

test('the script states its verdict against the page: match, mismatch or not checked', () => {
  const { r, s } = script('berkey98~npat', 'REML');
  assert.ok(s.includes('page_logLik <- ' + String(r.logLik)));
  assert.ok(s.includes('page_coef <- c(' + r.beta.map(String).join(', ') + ')'));
  assert.match(s, /page_boundary <- TRUE/);
  for (const w of ['CHECK: MATCH', 'CHECK: MISMATCH', 'CHECK: NOT CHECKED']) assert.ok(s.includes(w), w);
  // without the page's numbers there is nothing to compare, and the script says nothing about a match
  assert.doesNotMatch(M.rScript(pick('berkey98~npat', 'REML').data, { method: 'REML', level: 95, Psi: r.Psi }, ['o1', 'o2']), /CHECK:/);
});

test('the page download passes the fitted log-likelihood and coefficients for the check', () => {
  const ui = fs.readFileSync(path.join(__dirname, '..', 'metareg-ui.js'), 'utf8');
  assert.match(ui, /rScript\(state\.data, \{[^}]*logLik: state\.result\.logLik[^}]*beta: state\.result\.beta/);
});

function rscript() {
  const c = [process.env.RSCRIPT, 'Rscript', 'C:/Program Files/R/R-4.6.0/bin/Rscript.exe'].filter(Boolean);
  for (const b of c) { try { if (cp.spawnSync(b, ['-e', 'library(mvmeta)'], { stdio: 'ignore' }).status === 0) return b; } catch (e) {} }
  return null;
}
const R = rscript();

for (const [id, method] of BOUNDARY) {
  test(`${id} ${method}: the exported script runs in mvmeta and reproduces the page's boundary fit`, { skip: !R && 'Rscript with mvmeta not found' }, () => {
    const { r, s } = script(id, method);
    const f = path.join(os.tmpdir(), 'alm-mv-boundary-' + process.pid + '.R');
    fs.writeFileSync(f, s + 'cat("\\nRES", sprintf("%.10f", c(coef(fit), as.numeric(logLik(fit)))), "\\n")\n');
    const run = cp.spawnSync(R, [f], { encoding: 'utf8' }); fs.unlinkSync(f);
    assert.equal(run.status, 0, 'the script stops with an R error: ' + String(run.stderr).split('\n').filter((l) => /rror/.test(l)).join(' '));
    const v = run.stdout.split('RES')[1].trim().split(/\s+/).map(Number), p = r.beta.length;
    assert.ok(Math.abs(v[p] - r.logLik) < 1e-6, `logLik R ${v[p]} page ${r.logLik}`);
    r.beta.forEach((b, i) => assert.ok(Math.abs(v[i] - b) < 1e-5 * Math.max(1, Math.abs(b)), `coef ${i}: R ${v[i]} page ${b}`));
    assert.match(run.stdout, /CHECK: MATCH/);
  });
}
