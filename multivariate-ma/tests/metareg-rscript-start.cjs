'use strict';
// The downloaded mvmeta script must reproduce the page's fit. mvmeta's default single start can stop at another local
// optimum (bimodal6 ~ x1, REML: page logLik -58.2451 with rho = +1; mvmeta's default start -58.9477 with rho = -1), so
// the script starts mvmeta at the page's fitted Psi (control initPsi), as the reference generator did with its starts.
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const M = require('../metareg.js');
const ref = require('./metareg-reference.json').cases.find((c) => c.id === 'bimodal6~x1' && c.method === 'REML');
const data = { y: ref.y, S: ref.S, X: ref.X, names: ref.moderators };

test('REML/ML scripts start mvmeta at the page\'s fitted Psi; fixed-effect scripts do not', () => {
  const r = M.fit(data, { method: 'REML', level: 95 });
  assert.equal(r.status, 'ok');
  const s = M.rScript(data, { method: 'REML', level: 95, Psi: r.Psi }, ['o1', 'o2']);
  assert.match(s, /control = list\(reltol = 1e-14, maxiter = 10000, initPsi = matrix\(c\([^)]*\), 2\)\)/);
  assert.doesNotMatch(M.rScript(data, { method: 'FIXED', level: 95, Psi: r.Psi }, ['o1', 'o2']), /initPsi/);
});

test('the page download passes the fitted Psi', () => {
  const ui = fs.readFileSync(path.join(__dirname, '..', 'metareg-ui.js'), 'utf8');
  assert.match(ui, /rScript\(state\.data, \{[^}]*Psi: state\.result\.Psi/);
});

function rscript() {
  const c = [process.env.RSCRIPT, 'Rscript', 'C:/Program Files/R/R-4.6.0/bin/Rscript.exe'].filter(Boolean);
  for (const b of c) { try { if (cp.spawnSync(b, ['-e', 'library(mvmeta)'], { stdio: 'ignore' }).status === 0) return b; } catch (e) {} }
  return null;
}

test('the exported script reproduces the page fit in mvmeta (bimodal6 ~ x1, REML)', { skip: !rscript() && 'Rscript with mvmeta not found' }, () => {
  const r = M.fit(data, { method: 'REML', level: 95 });
  const f = path.join(os.tmpdir(), 'alm-mv-start-' + process.pid + '.R');
  fs.writeFileSync(f, M.rScript(data, { method: 'REML', level: 95, Psi: r.Psi }, ['o1', 'o2']) + 'cat("\\nRES", sprintf("%.10f", c(coef(fit), as.numeric(logLik(fit)))), "\\n")\n');
  const out = cp.execFileSync(rscript(), [f], { encoding: 'utf8' }); fs.unlinkSync(f);
  const v = out.split('RES')[1].trim().split(/\s+/).map(Number);
  assert.ok(Math.abs(v[4] - r.logLik) < 1e-5, `logLik R ${v[4]} page ${r.logLik}`);
  ref.coef.forEach((c, i) => assert.ok(Math.abs(v[i] - c) < 3e-4 * Math.max(1, Math.abs(c)), `coef ${i}: R ${v[i]} ref ${c}`));
});
