// prediction-interval-ma: fresh installed pimeta::pima(method="boot") reference.
// Regenerate: Rscript --vanilla prediction-interval-ma/validate/pimeta-bootstrap-native.R
// Same seed/RNG stream makes this a deterministic numerical comparison, not a
// Monte Carlo coverage claim. No statistical tolerance relaxation is needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../../../../shared/pima.js');
const ref = JSON.parse(readFileSync(new URL('../../../../prediction-interval-ma/validate/pimeta-bootstrap-native.json', import.meta.url), 'utf8'));
const cases = [
  { id: 'three-mixed', y: [-0.3, 0.2, 0.8], se: [0.2, 0.3, 0.25], alpha: 0.05, seed: 42 },
  { id: 'four-heterogeneous', y: [-0.8, -0.1, 0.5, 1.2], se: [0.15, 0.35, 0.2, 0.45], alpha: 0.1, seed: 3141592 },
  { id: 'six-low-spread', y: [0.1, 0.12, 0.08, 0.11, 0.09, 0.13], se: [0.2, 0.25, 0.3, 0.22, 0.27, 0.18], alpha: 0.05, seed: 20261229 }
];
const fields = ['muhat', 'tau2h', 'lpi', 'upi', 'lci', 'uci', 'nup', 'nuc'];
const tolerance = 1e-6; // abs(page-R) / max(1, abs(R))

test('table bootstrap: real page engine vs compiled pimeta on 3 synthetic cases', () => {
  const html = readFileSync(new URL('../../../../prediction-interval-ma/index.html', import.meta.url), 'utf8');
  assert.match(html, /<script src="\.\.\/shared\/pima\.js"><\/script>/);
  assert.equal(ref.cases.length, cases.length);
  assert.equal(ref.tolerance, tolerance);
  let worst = 0;
  function same(got, want, label) {
    assert.ok(Number.isFinite(got) && Number.isFinite(want), `${label}: nonfinite result`);
    const error = Math.abs(got - want) / Math.max(1, Math.abs(want));
    assert.ok(error <= tolerance, `${label}: page=${got}, R=${want}, scaled error=${error}, tolerance=${tolerance}`);
    worst = Math.max(worst, error);
  }
  for (const [i, s] of cases.entries()) {
    const r = ref.cases[i];
    const options = { method: 'boot', B: 6000, seed: s.seed, alpha: s.alpha, sampling: 'table', nodes: 400 };
    assert.equal(r.id, s.id);
    assert.deepEqual(r.y, s.y);
    assert.deepEqual(r.se, s.se);
    assert.deepEqual(r.options, options);
    assert.deepEqual(Object.keys(r.expected).sort(), [...fields].sort());
    assert.equal(r.first_draws.length, 8);
    const got = P.pima(s.y, s.se, options);
    // Explicit negative control: realistic endpoint corruption on an in-memory
    // result only. This never changes the engine or the saved reference.
    if (process.env.PIMA_BOOTSTRAP_PERTURB === '1' && i === 0) got.upi += 0.01;
    for (const f of fields) same(got[f], r.expected[f], `${s.id}.${f}`);
    assert.equal(got.nup, s.y.length - 1);
    assert.equal(got.nuc, s.y.length - 1);
    assert.equal(got.rnd.length, options.B);
    assert.ok(got.rnd.every(v => Number.isFinite(v) && v >= 0));
    r.first_draws.forEach((v, j) => same(got.rnd[j], v, `${s.id}.rnd[${j}]`));
  }
  console.log(`Checked on ${cases.length} synthetic cases against ${ref.provenance.R}, pimeta ${ref.provenance.packages.pimeta}; max scaled error=${worst}`);
});
