// mixmeta 1.2.2 register row 14 (fault class H): a value the data cannot determine is printed as an estimate
// (mixmeta returns its REML starting value for tau2 when tau2 is not identifiable, with converged = TRUE).
//
// Analogue on multi-outcome-ma/: when no study reports two outcomes together, their between-study covariance is in
// no study's likelihood term. On origin/main 4a5d07e the page still printed a number for it:
//   2 outcomes, 3 studies report only outcome 1 and 3 only outcome 2:  "rho_between 0.000", covariance "0.0000"
//     (0 is the value the search starts from; every rho in [-1, 1] gives the same -2logL_R, checked below);
//   3 outcomes, outcomes 1 and 3 never together:  Sigma_RE[1,3] printed as 0.1874.
// The pooled effects and SEs do not depend on that entry and are unchanged.
// Synthetic numbers, not clinical data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const MO = require('../../../../shared/multi-outcome-ma.js');
const page = () => loadPage('multi-outcome-ma/index.html', { shared: ['shared/ma-core.js', 'shared/multi-outcome-ma.js'] });
function run(src, rho = '0') {
  const p = page(); p.el('src').value = src; p.el('f-rho-within').value = rho; p.fire('btn-run');
  return { p, summary: text(p.el('bivariate-summary').innerHTML).replace(/\s+/g, ' '),
    sigma: p.el('qs:#sigma-table tbody').innerHTML, compare: text(p.el('qs:#compare-table tbody').innerHTML).replace(/\s+/g, ' ') };
}
const cells = html => [...html.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(r => [...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(c => text(c[1]).trim()));

const SPLIT2 = 'a,0.1,0.1,NA,NA\nb,0.5,0.1,NA,NA\nc,0.3,0.12,NA,NA\nd,NA,NA,0.2,0.1\ne,NA,NA,0.9,0.1\nf,NA,NA,0.5,0.1';
const SPLIT3 = 'a,0.1,0.1,0.2,0.1,NA,NA\nb,0.5,0.1,0.7,0.1,NA,NA\nc,0.3,0.12,0.2,0.1,NA,NA\nd,NA,NA,0.2,0.1,0.4,0.1\ne,NA,NA,0.9,0.1,1.2,0.1\nf,NA,NA,0.5,0.1,0.3,0.1\ng,0.9,0.1,1.0,0.1,NA,NA\nh,NA,NA,0.0,0.1,-0.4,0.1';

test('2 outcomes never reported together: the likelihood does not depend on the between-study correlation', () => {
  const studies = SPLIT2.split('\n').map(l => { const f = l.split(',').map(Number); return { y: [f[1], f[3]], V: [[f[2] * f[2] || NaN, NaN], [NaN, f[4] * f[4] || NaN]] }; });
  const at = rho => { const S = [[0.0314, rho * Math.sqrt(0.0314 * 0.1133)], [rho * Math.sqrt(0.0314 * 0.1133), 0.1133]]; return MO._replLogLik(studies, S, MO._muGivenSigma(studies, S, 2).mu); };
  const f0 = at(0);
  for (const rho of [-1, -0.9, 0.5, 0.99, 1]) assert.ok(Math.abs(at(rho) - f0) < 1e-12, `-2logL_R at rho ${rho} differs from rho 0`);
});

test('2 outcomes never reported together: the page says "not identified" instead of rho 0.000 and covariance 0.0000', () => {
  const r = run(SPLIT2);
  assert.match(r.summary, /k \(complete\) 0 \/ 6/);
  assert.match(r.summary, /ρ_between not identified \(no study reports both\)/);
  assert.doesNotMatch(r.summary, /ρ_between -?\d/);
  const c = cells(r.sigma);
  assert.equal(c[0][1], 'not identified'); assert.equal(c[1][0], 'not identified');
  assert.match(c[0][0], /^0\.0314$/); assert.match(c[1][1], /^0\.1133$/);
  const out = r.p.ctx.__almLastMultiOutcome().bivariate;
  assert.equal(out.rho_between, null);
  assert.match(out.rho_between_note, /no study reports both outcomes/);
  // each outcome is then pooled exactly as on its own (univariate REML): 0.3000 (0.1194) and 0.5333 (0.2028)
  assert.match(r.compare, /Univariate RE 0\.3000 0\.1194 .* Bivariate REML 0\.3000 0\.1194/);
  assert.match(r.compare, /Univariate RE 0\.5333 0\.2028 .* Bivariate REML 0\.5333 0\.2028/);
});

test('3 outcomes, outcomes 1 and 3 never together: that covariance cell says "not identified"; the others are numbers', () => {
  const r = run(SPLIT3);
  const c = cells(r.sigma);
  assert.equal(c[0][2], 'not identified'); assert.equal(c[2][0], 'not identified');
  for (const [a, b] of [[0, 0], [0, 1], [1, 0], [1, 1], [1, 2], [2, 1], [2, 2]]) assert.match(c[a][b], /^-?\d+\.\d{4}$/, `cell ${a},${b}`);
  const fit = r.p.ctx.__almLastMultiOutcome().multivariate;
  assert.deepEqual(JSON.parse(JSON.stringify(fit.notIdentifiedPairs)), [[0, 2]]);
  // pooled effects are unaffected by the unidentified entry (same as main): 0.3927, 0.4625, 0.4715
  assert.match(r.summary, /μ̂1 \(joint\) 0\.3927 μ̂2 \(joint\) 0\.4625 μ̂3 \(joint\) 0\.4715/);
});

test('when studies do report both outcomes nothing changes: the default example and a tau = 0 fit', () => {
  const p = page();
  p.el('src').value = /<textarea id="src"[^>]*>([\s\S]*?)<\/textarea>/.exec(p.html)[1];
  p.el('f-rho-within').value = /id="f-rho-within"[^>]*value="([^"]*)"/.exec(p.html)[1];
  p.fire('btn-run');
  const fit = p.ctx.__almLastMultiOutcome().bivariate;
  assert.ok(fit.k_complete > 0);
  assert.deepEqual(JSON.parse(JSON.stringify(fit.notIdentifiedPairs)), []);
  assert.doesNotMatch(text(p.el('qs:#sigma-table tbody').innerHTML), /not identified/);
  const z = run('a,0.1,0.1,0.2,0.1\nb,0.1,0.1,0.2,0.1\nc,0.1,0.1,0.2,0.1');
  assert.match(z.summary, /ρ_between not identified \(τ = 0\)/);
});
