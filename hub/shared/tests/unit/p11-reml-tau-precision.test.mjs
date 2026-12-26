// Codex/agy review of #761 (9 Dec 2026): the exported reml_tau() took eigenvalues of the
// contrast covariance H'diag(v)H. Those carry absolute error ~eps*max(v), so a variance
// many decades below the largest lost its digits: vi = [1e-12, 1e-12, 1] gave 9.99987e-13
// instead of 1e-12, [1e-18, 1e-18, 1] gave 0, and [1e-20 x4, 1] stopped with "REML contrast
// covariance exceeds numerical precision". The REML terms are now sums of non-negative
// pairwise terms, which keep relative precision. Expected values are analytic: the far
// study (vi = 1) has weight ~1e-12 or less, so tau2 is the two-study or equal-variance
// closed form of the precise studies. metafor 4.4 gets case 3 wrong (1.26e-18) and warns.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cases, stateFor, build } from './p11-r4-cases.mjs';
import { definitions, runR, rSkip } from './p11-r4-review-support.mjs';

const extreme = [
  { id: 'two at 1e-12', yi: [0, 2e-6, 0.5], vi: [1e-12, 1e-12, 1], tau2: 1e-12 },
  { id: 'two at 1e-18', yi: [0, 2e-9, 0.5], vi: [1e-18, 1e-18, 1], tau2: 1e-18 },
  { id: 'four at 1e-20', yi: [0, 2e-10, -1e-10, 3e-10, 0.5], vi: [1e-20, 1e-20, 1e-20, 1e-20, 1], tau2: 7e-20/3 },
  // Codex second opinion (#761/#804): fourth powers of the weights overflowed before the division by W^2.
  { id: 'two at 1e-80', yi: [0, 2e-40, 0.5], vi: [1e-80, 1e-80, 1], tau2: 1e-80 },
  { id: 'one at 1e90', yi: [0.1, 0.5, 0.2], vi: [1e90, 0.09, 0.04], tau2: 0 },
  // Round 2: powers of q = w/W underflowed (A = 0 at t = 0, the whole interval discarded, tau2 0); the
  // maximiser solves 9t^3 - 3t^2 - 28t - 17 = 0 (Codex second opinion, from the contrast likelihood).
  { id: 'one at 1e-180', yi: [0, 2, 3], vi: [1e-180, 1, 1], tau2: 2.169092399993333 },
  // Round 2 (agy): a mode below 2^-200 * upper; 200 bisection steps left an unpolished point that hid it.
  // The far study has weight ~1e-61 of the others, so tau2 = ((y1 - y2)^2 - 2e-80)/2 = 5.05e-62.
  { id: 'mode below upper times 2 to the -200', yi: [0, 3.178049716414141e-31, 0.5], vi: [1e-80, 1e-80, 1], tau2: 5.05e-62 },
  // Codex second opinion on 3572b8ba: y'P^3y overflowed at t = 0 and the search stopped. Two very precise studies
  // 2 apart: the value is the maximum of the two-contrast restricted likelihood.
  { id: 'two at 1e-110', yi: [0, 2, 0.5], vi: [1e-110, 1e-110, 1], tau2: 1.2530824310379352 },
  { id: 'two at 1e-180', yi: [0, 2, 0.5], vi: [1e-180, 1e-180, 1], tau2: 1.2530824310379352 },
];
// Ordinary data must not move: these are the metafor REML values to 1e-12.
const ordinary = [
  { id: 'ordinary 5', yi: [0.1, 0.3, 0.35, 0.9, -0.2], vi: [0.01, 0.04, 0.02, 0.09, 0.05] },
  { id: 'ordinary 3', yi: [0.1, 0.3, 1], vi: [1e-12, 1e-12, 1] },
  { id: 'boundary', yi: [0.1, 0.3, 1.2], vi: [1e-12, 1, 1] },
];

test('reml_tau keeps relative precision when sampling variances span 20 decades', { skip: rSkip }, () => {
  const lit = a => 'c(' + a.map(x => String(x)).join(', ') + ')';
  const script = definitions(build(stateFor(cases[0]))) + extreme.map(c =>
    `cat("${c.id}", format(tryCatch(reml_tau(${lit(c.yi)}, ${lit(c.vi)}), error = function(e) NA), digits = 17), "\\n")`).join('\n') + '\n' +
    ordinary.map(c => `cat("${c.id}", format(reml_tau(${lit(c.yi)}, ${lit(c.vi)}) - suppressWarnings(metafor::rma(${lit(c.yi)}, ${lit(c.vi)}, method = "REML", control = list(threshold = 1e-14, maxiter = 10000L))$tau2), digits = 17), "\\n")`).join('\n') + '\n';
  const run = runR(script);
  assert.equal(run.status, 0, run.output);
  for (const c of extreme) {
    const m = run.output.match(new RegExp(`^${c.id} (\\S+)`, 'm'));
    assert.ok(m, `${c.id}: no output\n${run.output}`);
    const got = Number(m[1]);
    assert.ok(Number.isFinite(got) && (c.tau2 === 0 ? got === 0 : Math.abs(got - c.tau2) / c.tau2 <= 1e-6), `${c.id}: ${m[1]} versus ${c.tau2}`);
  }
  for (const c of ordinary) {
    const m = run.output.match(new RegExp(`^${c.id} (\\S+)`, 'm'));
    assert.ok(m && Math.abs(Number(m[1])) <= 1e-12, `${c.id}: difference from metafor ${m && m[1]}`);
  }
});

// Codex and agy on 78f39f73: buildParity() seeded its pre-check with an unscaled score that is NaN when one study is
// far more precise (se 1e-90), so the script stopped before any fit. The 1e150 case must still refuse: metafor 5.2.1
// never returns there (a -Inf Fisher-scoring step), even with tau2 given.
test('the parity script fits when one study is far more precise, and still refuses what metafor cannot fit', { skip: rSkip }, async () => {
  const { createRequire } = await import('node:module');
  const R = createRequire(import.meta.url)('../../../../influence/r-script.js');
  const script = (yi, sei) => R.buildParity({ schema: 'influence-parity-v1', input: yi.map((y, i) => ({ study: 'S' + (i + 1), yi: y, sei: sei[i] })),
    options: { panels: ['rstudent'], infonly: false, logcov: true, label: 'name', digits: 4, baujat: { symbol: 'number', grid: true } } });
  for (const sei of [[1e-90, 1, 1], [1e-55, 1e-55, 1]]) {
    const run = runR(script([0, 2, 3], sei) + 'cat("TAU2", format(res$tau2, digits = 17), "\\n")\n');
    assert.equal(run.status, 0, run.output);
    const tau2 = Number(run.output.match(/TAU2 (\S+)/)[1]);
    if (sei[1] === 1) assert.ok(Math.abs(tau2 - 2.169092399993333) < 1e-6, String(tau2));
  }
  const refused = runR(script([0, 0.5, 0.2], [1e150, 0.3, 0.2]));
  assert.notEqual(refused.status, 0);
  assert.match(refused.output, /metafor cannot fit/);
});
