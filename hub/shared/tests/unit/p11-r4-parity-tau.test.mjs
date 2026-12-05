// The parity R script (influence/r-script.js buildParity, the page's "influence-parity.R"
// export) must select REML tau2 with the same global likelihood routine as build().
// A local start (score at 0 <= 0 -> tau2.init 0) left metafor's Fisher scoring on the
// boundary, so on multimodal REML data the parity script fitted tau2 = 0 while the app
// showed the higher-likelihood interior mode (shallow-interior-beats-boundary: 3.8192).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { cases, stateFor, root } from './p11-r4-cases.mjs';
import { rSkip, runR, definitions } from './p11-r4-review-support.mjs';

const R = createRequire(import.meta.url)(fileURLToPath(new URL('influence/r-script.js', root)));
const ids = ['shallow-interior-beats-boundary', 'ordinary', 'boundary-beats-interior'];
const parityObject = c => ({
  schema: 'influence-parity-v1',
  input: c.yi.map((yi, i) => ({ study: `Study ${i+1}`, yi, sei: Math.sqrt(c.vi[i]) })),
  options: { panels: [], digits: 4, infonly: false, baujat: { symbol: 'number', grid: false } }
});
const near = (a, b, label) => assert.ok(Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b)/Math.max(1, Math.abs(b)) <= 1e-6, `${label}: R ${a} versus app ${b}`);
const block = (s, from, to) => {
  const a = s.indexOf(from), b = s.indexOf(to, a);
  assert.ok(a >= 0 && b > a, `missing ${from}`);
  return s.slice(a, b + to.length);
};

test('P11-R4 parity script: fitter text is build()\'s global REML selection, not a local start', () => {
  const c = cases.find(x => x.id === 'ordinary');
  const parity = R.buildParity(parityObject(c)), analysis = R.build(stateFor(c));
  for (const [from, to] of [['reml_tau <- function(y, v) {', '\n}\n'], ['refit <- function(...) {', '\n}\n'],
    ['fit <- function(y, v, slab)', '\n'], ['code <- ', '\n']]) {
    assert.equal(block(parity, from, to), block(analysis, from, to), from);
  }
  assert.equal(/tau2\.init <- start_tau/.test(parity), false, 'no local tau2 start in the parity fitter');
});

for (const id of ids) {
  test(`P11-R4 parity script: ${id} full and deletion tau2 match the app`, { skip: rSkip }, () => {
    const c = cases.find(x => x.id === id), state = stateFor(c);
    const script = definitions(R.buildParity(parityObject(c))) +
      'res <- fit(dat$yi, dat$vi, dat$study)\n' +
      'inf <- influence(res, code2 = code)\n' +
      'cat(sprintf("TAU2 %.17g\\n", res$tau2)); cat(sprintf("DEL %.17g\\n", inf$inf$tau2.del))\n';
    const run = runR(script);
    assert.equal(run.status, 0, run.output);
    const full = Number(/TAU2 (\S+)/.exec(run.output)[1]);
    const del = [...run.output.matchAll(/DEL (\S+)/g)].map(m => Number(m[1]));
    near(full, state.full.tau2, `${id} full tau2`);
    assert.equal(del.length, state.diag.length, run.output);
    state.diag.forEach((d, i) => near(del[i], d.loo_tau2, `${id} deletion ${i} tau2`));
  });
}
