// multi-outcome-ma with 3 and 4 outcomes against R (archived reference:
// multi-outcome-ma-kvariate-r-validation.R -> .json; metafor::rma.mv(struct = "UN"), REML).
// 30 random sets: 5-16 studies, within-study correlation 0 / 0.3 / 0.6, some missing outcomes.
//
// Fault found on main b7df9fca (fail-first below): fitKvariate started one Newton search from the
// per-outcome REML taus. With the log-Cholesky parameters a tau drifting toward 0 has a vanishing
// gradient, and on 4 of the 30 sets (kv1, kv4, kv13, kv24) the search stopped at a worse REML
// optimum: -2 log L_R up to 3.1 above metafor's, pooled mu off by up to 0.047. It now runs full
// searches from 5 starts to their stopping criteria or iteration limit, then keeps the lowest finite objective.
// Limitation closed: the page said "Roadmap: K >= 3"; it now fits 3 or more outcomes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
require('../../../../shared/ma-core.js');
const M = require('../../../../shared/multi-outcome-ma.js');
const REF = JSON.parse(readFileSync(new URL('./multi-outcome-ma-kvariate-r-validation.json', import.meta.url), 'utf8'));
const ARCHIVED_ATOL = 2e-6;
const studiesOf = c => c.studies.map(s => {
  const y = s.y.map(v => v ?? NaN), se = s.se.map(v => v ?? NaN);
  return { y, se, V: se.map((a, i) => se.map((b, j) => (i === j ? a * a : (Number.isFinite(a) && Number.isFinite(b) ? c.rho_within * a * b : NaN)))) };
});
const gOf = c => Array.from({ length: c.K }, (_, i) => Array.from({ length: c.K }, (_, j) => c.G[i + j * c.K]));

test('multi-outcome-ma K = 3/4: REML fit reaches metafor rma.mv on all 30 sets', () => {
  for (const c of REF.cases) {
    const st = studiesOf(c), f = M.fitKvariate(st, c.K), G = gOf(c);
    // objective at metafor's G, on the app's own likelihood (constants differ from logLik())
    const llR = M._replLogLik(st, G, M._muGivenSigma(st, G, c.K).mu);
    assert.ok(f.neg2LogLikR <= llR + 1e-7, `${c.name}: -2logL_R ${f.neg2LogLikR} vs metafor's ${llR}`);
    c.b.forEach((b, k) => {
      assert.ok(Math.abs(f.mu[k] - b) < ARCHIVED_ATOL, `${c.name} mu${k}: ${f.mu[k]} vs ${b}`);
      assert.ok(Math.abs(f.se[k] - c.se[k]) < ARCHIVED_ATOL, `${c.name} se${k}: ${f.se[k]} vs ${c.se[k]}`);
    });
  }
});

test('multi-outcome-ma page documents the enforced archived mean and SE tolerance', () => {
  const html = readFileSync(new URL('../../../../multi-outcome-ma/index.html', import.meta.url), 'utf8');
  const bound = html.match(/pooled μ and SE within ([\d.]+)×10⁻⁶/);
  assert.ok(bound, 'state an archived accuracy bound covering both pooled means and SEs');
  assert.equal(Number(bound[1]) * 1e-6, ARCHIVED_ATOL);
});

test('multi-outcome-ma page: a 3-outcome input is fitted, not refused or truncated', () => {
  const c = REF.cases.find(x => x.K === 3 && x.rho_within === 0.3);
  const p = loadPage('multi-outcome-ma/index.html', { shared: ['shared/ma-core.js', 'shared/multi-outcome-ma.js'] });
  p.el('src').value = c.studies.map((s, i) => ['S' + (i + 1)].concat(s.y.flatMap((y, k) => [y ?? 'NA', s.se[k] ?? 'NA'])).join(', ')).join('\n');
  p.el('f-rho-within').value = String(c.rho_within);
  p.fire('btn-run');
  const last = p.ctx.__almLastMultiOutcome && p.ctx.__almLastMultiOutcome();
  assert.ok(last && last.K === 3, 'fitted with K = 3');
  c.b.forEach((b, k) => assert.ok(Math.abs(last.multivariate.mu[k] - b) < 1e-5, `mu${k}`));
  assert.match(text(p.el('bivariate-summary').innerHTML), /μ̂3 \(joint\)/);
});

test('multi-outcome-ma page: rows with different numbers of outcomes are refused by name', () => {
  const p = loadPage('multi-outcome-ma/index.html', { shared: ['shared/ma-core.js', 'shared/multi-outcome-ma.js'] });
  p.el('src').value = 'A, -0.3, 0.1, -0.4, 0.2\nB, -0.2, 0.1, -0.3, 0.2, -0.1, 0.3\nC, -0.25, 0.1, -0.35, 0.2';
  p.fire('btn-run');
  assert.match(text(p.el('bivariate-summary').innerHTML), /line 2 \("B"\) has 3 outcomes; the first row has 2/);
});
