// A11 (KNOWN_BUGS_FOR_ALLMETA_LANE, 2 Dec 2026): for studies with very small standard errors the tau integrals
// missed their tolerance (yi = (1, 1), se = 2^-30: H1RE log marginal 0.1583051 against R 0.1583012), because
// adaptive Simpson on the tau scale used a tolerance relative to the integrand's PEAK, while the integral is a
// spike of width ~se at tau = 0 plus a ~se/tau tail over ten decades, so it is ~1e-8 of the peak.
// Requirement: every log marginal likelihood, both inclusion log Bayes factors and both model-averaged effects
// agree with the independent R oracle (robma/tests/A11-oracle.R -> A11-oracle.json) to 1e-9 of max(1, |R|),
// and each case returns within the time limit (the hang guard of _logIntTau must not be traded for accuracy).
const { test } = require('node:test'), a = require('node:assert/strict'), path = require('node:path');
const R = require(path.join(__dirname, 'A11-oracle.json'));
const { analysis } = require(path.join(__dirname, '..', '..', 'shared', 'robma.js'));
const INPUT = { // inputs are typed here exactly (the JSON copy of sei is rounded to 15 digits)
  a11: [[1, 1], [2 ** -30, 2 ** -30]], tiny_1e9: [[0.4, 0.5], [1e-9, 2e-9]], tiny_diff: [[0.1, 0.9], [1e-8, 1e-8]],
  mixed: [[0.2, 0.25, 0.6], [1e-7, 0.1, 0.3]], tiny_1e6: [[1, 1, 1], [1e-6, 1e-6, 1e-6]],
  ordinary: [[0.2, 0.5, -0.1, 0.35], [0.1, 0.2, 0.15, 0.12]], k1: [[0.3], [0.2]], wide: [[0.5, -0.4], [2, 3]],
  null_tight: [[0, 0], [1e-5, 1e-5]],
};
const TOL = 1e-9;
const close = (app, ref, what) => {
  const d = Math.abs(app - ref) / Math.max(1, Math.abs(ref));
  a.ok(Number.isFinite(app) && d <= TOL, `${what}: page ${app} vs R ${ref} (scaled difference ${d.toExponential(2)})`);
};
test('oracle and the case list match', () => a.deepEqual(Object.keys(R).sort(), Object.keys(INPUT).sort()));
for (const [name, [yi, sei]] of Object.entries(INPUT)) {
  test(`A11 ${name}: tau integrals agree with R to 1e-9`, () => {
    const t0 = Date.now(), r = analysis(yi, sei), ms = Date.now() - t0, ref = R[name];
    a.ok(ms < 5000, `${name} took ${ms} ms`);
    for (const m of ['H0FE', 'H1FE', 'H0RE', 'H1RE']) close(r.logMarginal[m], ref.logMarginal[m], `${name} log marginal ${m}`);
    close(r.logBfEffect, ref.logBfEffect, `${name} log BF effect`);
    close(r.logBfHetero, ref.logBfHetero, `${name} log BF heterogeneity`);
    close(r.muH1RE, ref.muH1RE, `${name} E[mu | H1RE]`);
    close(r.muMA, ref.muMA, `${name} model-averaged mu`);
  });
}
