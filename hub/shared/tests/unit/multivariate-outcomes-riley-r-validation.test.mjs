// multivariate-outcomes, Riley (2008) overall-correlation mode (fitRiley) against an independent R implementation.
//
// No R package fits this model for more than two outcomes (metamisc::riley is bivariate; the app's own fixture has two
// bivariate datasets from it). multivariate-outcomes-riley-r-validation.R is our own R implementation of the published
// model: the restricted likelihood written out and maximised from 12 starts (BFGS with Richardson gradients, then
// Newton). 11 datasets with 2 to 5 outcomes, some with missing outcomes. Where R finds an interior maximum the app must
// report it; where R's maximum has a singular correlation matrix the app must refuse (it reports no boundary fit).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const E = require(path.join(here, '..', '..', '..', '..', 'shared', 'multivariate-outcomes.js'));
const FX = JSON.parse(readFileSync(path.join(here, 'multivariate-outcomes-riley-r-validation.json'), 'utf8'));

test('Riley mode: interior fits match the independent R fit; boundary fits are refused', () => {
  let n = 0, interior = 0, boundary = 0, notScored = 0; const fail = [], max = {};
  const chk = (id, q, d, tol) => { n++; if (Number.isFinite(d)) max[q] = Math.max(max[q] || 0, d); if (!(d <= tol)) fail.push(`${id} ${q}: ${d}`); };
  for (const [nm, c] of Object.entries(FX.cases)) {
    const R = c.riley, A = E.fitRiley(c, {}), p = c.outcomes.length;
    if (R.minEigR < 1e-6) { boundary++; n++; if (A.ok) fail.push(`${nm}: R is at a singular correlation matrix (min eigenvalue ${R.minEigR}) but the app reports a fit`); continue; }
    if (R.minEigR < 1e-3 || R.gradmax > 1e-5) { notScored++; continue; }   // too close to the boundary, or R not converged
    interior++;
    if (!A.ok) { n++; fail.push(`${nm}: app refused (${A.refused}) an interior fit, R min eigenvalue ${R.minEigR}`); continue; }
    chk(nm, 'logLik', Math.abs(A.logLik - R.logLik), 1e-7);
    assert.ok(A.logLik <= R.logLik + 1e-8 || Math.abs(A.logLik - R.logLik) < 1e-7, `${nm}: app above R`);
    for (let j = 0; j < p; j++) {
      const o = A.outcomes[j], se = R.se[j];
      chk(nm, 'mu', Math.abs(o.mu - R.mu[j]) / se, 1e-5); chk(nm, 'se', Math.abs(o.se / se - 1), 1e-5);
      chk(nm, 'psi', Math.abs(o.psi - R.psi[j]) / Math.max(R.psi[j], se), 1e-4);
      for (let l = 0; l < p; l++) if (j !== l) {
        if (R.coReported[j][l] === 0) { n++; if (A.R[j][l] !== null) fail.push(`${nm}: correlation ${j},${l} reported though no study has both`); }
        else chk(nm, 'R', Math.abs(A.R[j][l] - R.R[j][l]), 1e-5);
      }
    }
  }
  console.log(`Riley mode vs independent R: ${n - fail.length}/${n} checks; ${interior} interior fits, ${boundary} boundary fits (app must refuse), ${notScored} not scored; max differences ${JSON.stringify(max)}`);
  assert.ok(interior >= 8, `interior fits: ${interior}`);
  assert.deepEqual(fail, []);
});
