// The residuals R script (influence/influence-residuals.js buildR, the page's "influence-residuals.R"
// export) must select REML tau2 with the same global likelihood routine as build() and buildParity().
// A local start (score at 0 <= 0 -> tau2.init 0) left metafor's Fisher scoring on the boundary, so on
// multimodal REML data the residuals script fitted tau2 = 0 while the app showed the higher-likelihood
// interior mode (shallow-interior-beats-boundary: 3.8192) and reported "FAIL 36/51 app values differ".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { cases, stateFor, root } from './p11-r4-cases.mjs';
import { rSkip, runR } from './p11-r4-review-support.mjs';

const require = createRequire(import.meta.url);
const R = require(fileURLToPath(new URL('influence/r-script.js', root)));
const M = require(fileURLToPath(new URL('influence/influence-residuals.js', root)));
const ids = ['shallow-interior-beats-boundary', 'ordinary', 'boundary-beats-interior'];
const residualsScript = state => M.buildR(M.exportObject(M.compute(state.rows, state.full, state.diag), 'test'));
const near = (a, b, label) => assert.ok(Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b)/Math.max(1, Math.abs(b)) <= 1e-6, `${label}: R ${a} versus app ${b}`);
const block = (s, from, to) => {
  const a = s.indexOf(from), b = s.indexOf(to, a);
  assert.ok(a >= 0 && b > a, `missing ${from}`);
  return s.slice(a, b + to.length);
};

test('P11-R4 residuals script: fitter text is build()\'s global REML selection, not a local start', () => {
  const state = stateFor(cases.find(x => x.id === 'ordinary'));
  const residuals = residualsScript(state), analysis = R.build(state);
  for (const [from, to] of [['reml_tau <- function(y, v) {', '\n}\n'], ['refit <- function(...) {', '\n}\n'],
    ['fit <- function(y, v, slab)', '\n'], ['code <- ', '\n']]) {
    assert.equal(block(residuals, from, to), block(analysis, from, to), from);
  }
  assert.equal(/tau2\.init <- start_tau/.test(residuals), false, 'no local tau2 start in the residuals fitter');
  assert.match(residuals, /rstudent\(res, code2 = code\)/, 'deleted residuals refit each subset with the global selection');
});

for (const id of ids) {
  test(`P11-R4 residuals script: ${id} runs green and its tau2 matches the app`, { skip: rSkip }, () => {
    const state = stateFor(cases.find(x => x.id === id));
    const script = residualsScript(state).replace(/^(res <- .*)$/m, '$1\ncat(sprintf("TAU2 %.17g\\n", res$tau2))');
    assert.match(script, /cat\(sprintf\("TAU2/, 'probe inserted after the fit');
    const run = runR(script);
    const tau = /TAU2 (\S+)/.exec(run.output);
    assert.ok(tau, run.output);
    near(Number(tau[1]), state.full.tau2, `${id} full tau2`);
    assert.equal(run.status, 0, run.output);
    assert.match(run.output, /ALL (\d+)\/\1 app values reproduced/, run.output);
  });
}
