// Pinning tests: multi-outcome-ma/ (shared/multi-outcome-ma.js) against fault classes found in mixmeta 1.2.2
// (register rows in brackets). On the inputs below the page does not show these specific faults.
// Two faults this audit did find on the page have their own tests and fixes (narrow-ridge optimum; covariance of
// outcomes never reported together): rbug-mixmeta-multi-outcome-ma-reml-ridge / -unreported-pair.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadPage, text } from './helpers/page-vm.mjs';
import { logLik } from './helpers/rbug-mixmeta-mo-loglik.mjs';

const require = createRequire(import.meta.url);
const MO = require('../../../../shared/multi-outcome-ma.js');
const FX = JSON.parse(readFileSync(new URL('./rbug-mixmeta-mo-pins.json', import.meta.url), 'utf8'));
const B = FX.sets.find(s => s.name === 'berkey98').studies;
const toEngine = studies => studies.map(s => ({ label: s.label, y: s.y.map(v => (v === null ? NaN : v)), V: s.S }));
function runPage(src, rho = '0') {
  const p = loadPage('multi-outcome-ma/index.html', { shared: ['shared/ma-core.js', 'shared/multi-outcome-ma.js'] });
  p.el('src').value = src; p.el('f-rho-within').value = rho; p.fire('btn-run');
  return { summary: text(p.el('bivariate-summary').innerHTML).replace(/\s+/g, ' '), sigma: text(p.el('qs:#sigma-table tbody').innerHTML).replace(/\s+/g, ' '),
    compare: text(p.el('qs:#compare-table tbody').innerHTML).replace(/\s+/g, ' '), last: p.ctx.__almLastMultiOutcome };
}
const row = (s, al, seAl) => `${s.label}, ${s.y[0]}, ${Math.sqrt(s.S[0][0])}, ${al}, ${seAl}`;

// ---- class A [row 1]: REML optimum (fibrinogen is left to the multivariate-outcomes pins: this engine needs a minute for it)
for (const s of FX.sets.filter(x => x.name !== 'fibrinogen')) {
  test(`A: ${s.name} REML: the reported Sigma_RE is the optimum found by an independent multistart search`, () => {
    const K = s.outcomes.length, f = K === 2 ? MO.fitBivariate(toEngine(s.studies), {}) : MO.fitKvariate(toEngine(s.studies), K);
    const at = logLik(s.studies, f.Sigma_RE, true);
    assert.ok(at.logLik > s.reference.logLikREML_noXX - 5e-7, `log-likelihood at the reported Sigma_RE ${at.logLik} is below the reference optimum ${s.reference.logLikREML_noXX}`);
    assert.ok(at.logLik < s.reference.logLikREML_noXX + 5e-7);
    f.mu.forEach((m, j) => { assert.ok(Math.abs(m - at.mu[j]) < 1e-8 * Math.max(1, Math.abs(m))); assert.ok(Math.abs(f.se[j] - Math.sqrt(at.vcov[j][j])) < 1e-8); });
  });
}

// ---- classes B, G [rows 2, 3, 19]: a missing outcome is not an observed 0, whether or not its SE / covariance is supplied
test('B: Berkey with AL of study 2 missing and its variance and covariance still supplied: pooled AL -0.2645, not -0.2193', () => {
  const st = B.map((s, i) => ({ y: [s.y[0], i === 1 ? NaN : s.y[1]], V: s.S }));
  const f = MO.fitBivariate(st, {});
  assert.ok(Math.abs(f.mu[1] + 0.264508) < 2e-6, `pooled AL ${f.mu[1]}`);       // mixmeta default fit -0.264508; its inputna route -0.2193
  assert.ok(Math.abs(f.mu[0] - 0.3669334) < 2e-6);
  assert.equal(f.k_complete, 4); assert.equal(f.k_studies, 5);
});
test('B: on the page, "NA" for an effect and its SE leaves that outcome out; an SE typed beside "NA" is refused with the line named', () => {
  const typed = runPage(B.map((s, i) => row(s, i === 1 ? 'NA' : s.y[1], Math.sqrt(s.S[1][1]))).join('\n'), '0.4');
  const na = runPage(B.map((s, i) => row(s, i === 1 ? 'NA' : s.y[1], i === 1 ? 'NA' : Math.sqrt(s.S[1][1]))).join('\n'), '0.4');
  assert.match(typed.summary, /Not fitted: line 2 .*outcome 2 has an SE but no effect/); assert.equal(typed.sigma, ''); assert.equal(typed.compare, '');
  assert.match(na.summary, /k \(complete\) 4 \/ 5/);
  // univariate AL from the 4 studies that report it is unchanged by the missing row: REML -0.2553
  assert.match(na.compare, /Outcome 2 Univariate RE -0\.2553/);
});

// ---- classes H, I [rows 14, 21, 26, 42, 47]: degenerate or impossible input is refused with a reason
test('H/I: one study, an outcome reported once, a within-study correlation of 1 or 1.2, and a zero or negative SE are refused', () => {
  const full = B.map(s => row(s, s.y[1], Math.sqrt(s.S[1][1])));
  const refused = (r, re) => { assert.equal(r.last, null); assert.match(r.summary, /Not fitted/); assert.match(r.summary, re); assert.equal(r.sigma, ''); assert.equal(r.compare, ''); };
  refused(runPage(full[0]), /Need ≥ 2 studies/);
  refused(runPage(B.map((s, i) => row(s, i === 0 ? s.y[1] : 'NA', i === 0 ? Math.sqrt(s.S[1][1]) : 'NA')).join('\n')), /Outcome 2 needs observations from at least 2 studies/);
  refused(runPage(full.join('\n'), '1'), /Within-study correlation must be greater than -1 and less than 1/);
  refused(runPage(full.join('\n'), '1.2'), /Within-study correlation must be greater than -1 and less than 1/);
  refused(runPage(B.map((s, i) => row(s, s.y[1], i === 0 ? 0 : Math.sqrt(s.S[1][1]))).join('\n')), /Study "Pihlstrom", outcome 2 needs a positive finite SE/);
  refused(runPage(B.map((s, i) => row(s, s.y[1], i === 0 ? -0.1 : Math.sqrt(s.S[1][1]))).join('\n')), /Study "Pihlstrom", outcome 2 needs a positive finite SE/);
  // three outcomes: a common correlation of -0.6 is not a valid 3 x 3 correlation matrix (eigenvalue -0.2)
  refused(runPage('a,0.1,0.1,0.2,0.1,0.3,0.1\nb,0.2,0.1,0.3,0.1,0.4,0.1\nc,0.3,0.1,0.4,0.1,0.5,0.1', '-0.6'), /greater than -0\.5 and less than 1 for 3 outcomes/);
});
test('H: identical studies give tau = 0 and "not identified" for the between-study correlation, not a number', () => {
  const r = runPage('a,0.1,0.1,0.2,0.1\nb,0.1,0.1,0.2,0.1\nc,0.1,0.1,0.2,0.1');
  assert.match(r.summary, /τ₁ 0\.000 τ₂ 0\.000 ρ_between not identified \(τ = 0\)/);
});
