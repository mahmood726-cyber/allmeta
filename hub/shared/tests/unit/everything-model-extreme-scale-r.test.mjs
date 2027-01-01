// One-outcome, one-period ML only. R fits equivalent rescaled inputs; the
// page-loaded engine receives the extreme inputs unchanged. No external data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const E = createRequire(import.meta.url)('../../../../shared/everything-model.js');
const page = readFileSync(new URL('../../../../everything-model/index.html', import.meta.url), 'utf8');
assert.match(page, /<script src="\.\.\/shared\/everything-model\.js"><\/script>/);
const reference = JSON.parse(readFileSync(new URL('./everything-model-extreme-scale-reference.json', import.meta.url), 'utf8'));
// Written independently here, not taken from the oracle's computed output.
const cases = [
  { id: 'equal-variance', scale: 1e75, y: [-2, 0, 4], v: [1, 1, 1] },
  { id: 'unequal-variance', scale: 1e75, y: [-2, -0.5, 1, 3, 4], v: [0.5, 1, 2, 0.75, 1.5] },
  { id: 'zero-heterogeneity', scale: 1e75, y: [0.2, 0.2, 0.2, 0.2], v: [1, 1, 1, 1] },
];
const TOL = 1e-6; // absolute in the declared reference units; no relative floor
assert.equal(reference.tolerance, TOL);
assert.equal(reference.cases.length, cases.length);
for (const c of cases) {
  test(`extreme-scale ML vs rescaled R: ${c.id}`, () => {
    const saved = reference.cases.find(r => r.id === c.id);
    assert.ok(saved, `Missing R case ${c.id}`);
    assert.deepEqual({ id: saved.id, scale: saved.scale, y: saved.y, v: saved.v }, c);
    const rows = c.y.map((y, i) => ({ study: `synthetic-${i}`, time: 'baseline',
      outcome: 'outcome', yi: y * c.scale, vi: c.v[i] * c.scale * c.scale }));
    const fit = E.fit(rows, { biasScale: 0 });
    assert.equal(fit.ok, true, fit.error);
    const m = fit.mu.outcome;
    const got = { mu: m.estimate / c.scale, se: m.se / c.scale,
      tau2: fit.tau2_delta / c.scale / c.scale,
      lo: m.ci_lo / c.scale, hi: m.ci_hi / c.scale,
      logLik: fit.log_likelihood + rows.length * Math.log(c.scale) };
    // Fail-first mode models the realistic ML -> REML denominator error for
    // equal sampling variances: replace the ML tau2 with sample-variance minus v.
    // Only this returned value is perturbed; engine source is never written.
    if (process.env.EVERYTHING_EXTREME_PLANT === '1' && c.id === 'equal-variance') {
      const mean = c.y.reduce((a, b) => a + b, 0) / c.y.length;
      got.tau2 = c.y.reduce((a, y) => a + (y - mean) ** 2, 0) / (c.y.length - 1) - c.v[0];
    }
    for (const [field, want] of Object.entries(saved.reference)) {
      assert.ok(Number.isFinite(want) && Number.isFinite(got[field]), `${c.id} ${field}: nonfinite`);
      const error = Math.abs(got[field] - want);
      console.log(`# ${c.id} ${field}: page=${got[field]} R=${want} abs_error=${error}`);
      assert.ok(error <= TOL, `${c.id} ${field}: page=${got[field]} R=${want}; abs_error=${error} > ${TOL}`);
    }
  });
}
