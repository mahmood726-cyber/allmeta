// Related-package fault register, lane "sel", task 3: the pinned weightr 2.0.2 reference values in this repository
// and whether any of them was produced where a registered weightr fault bites.
// Register rows: 190 (unsorted steps: weights not reordered), 191 (pval = with a missing row: p-values shifted),
// 192 (Q-test p-value on k instead of k - 1 df), 193 (density plot), 194 (steps = 1 crashes).
// The three stored references are read here and checked for those regimes; nothing is recomputed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const ascending = (a) => a.every((x, i) => i === 0 || x > a[i - 1]);
// every weightfunct( ... ) call in a script, with its arguments
function calls(srcIn) {
  const src = srcIn.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n'); // comment lines are not calls
  const out = []; let at = 0;
  for (;;) {
    const i = src.indexOf('weightfunct(', at); if (i < 0) break;
    let depth = 0, j = i + 'weightfunct'.length;
    for (; j < src.length; j++) { if (src[j] === '(') depth++; else if (src[j] === ')' && --depth === 0) break; }
    out.push(src.slice(i, j + 1)); at = j;
  }
  return out;
}

test('pubbias-tests fixed-weights reference: sorted steps ending in 1, no pval argument, estimates only', () => {
  const ref = JSON.parse(read('pubbias-tests/validate/fixed-weights-reference.json'));
  const scen = Object.values(ref.scenarios);
  assert.equal(scen.length, 9);
  for (const s of scen) {
    assert.ok(ascending(s.steps), 'steps ascending (row 190 needs unsorted steps)');
    assert.equal(s.steps[s.steps.length - 1], 1);
    assert.ok(s.steps.length >= 2, 'row 194 needs steps = 1 alone');
    assert.equal(s.delta.length, s.steps.length);
  }
  assert.equal(ref.weightr.length, 594);
  const fields = new Set(); ref.weightr.forEach((w) => Object.keys(w).forEach((k) => fields.add(k)));
  // only the optimiser's parameters and objective are stored: no Q statistic or Q p-value (row 192), no SEs
  assert.deepEqual([...fields].sort(), ['ee', 'error', 'mu', 'nse', 'scenario', 'set', 'tau2', 'value', 'warn']);
  // the 9 weightr failures are all on the data set in very small units (weightr's optimiser, not a registered row)
  const errs = ref.weightr.filter((w) => w.error);
  assert.equal(errs.length, 9); assert.ok(errs.every((w) => w.set === 'tiny.scale' && /non-finite finite-difference/.test(w.error)));
  const src = read('pubbias-tests/validate/fixed-weights-reference.R'), c = calls(src);
  assert.equal(c.length, 1);
  assert.equal(c[0], 'weightfunct(yi, vi, steps = steps, weights = delta, fe = ee)');
  assert.doesNotMatch(c[0], /pval/); // row 191 needs user-supplied p-values
});

test('limit-ma 3PSM direction fixture: one sorted cut-point, no pval argument, no missing rows, Q p-value not stored', () => {
  const fx = JSON.parse(read('limit-ma/tests/fixtures/3psm-direction-less.json'));
  assert.equal(fx.steps, 0.025);
  const withW = fx.cases.filter((x) => x.weightr);
  assert.equal(fx.cases.length, 249); assert.equal(withW.length, 160);
  for (const x of fx.cases) assert.ok(x.te.every(Number.isFinite) && x.se.every((s) => Number.isFinite(s) && s > 0), 'no missing rows (row 191)');
  const fields = new Set(); withW.forEach((x) => Object.keys(x.weightr).forEach((k) => fields.add(k)));
  assert.deepEqual([...fields].sort(), ['LRT', 'convergence', 'delta', 'mu', 'se', 'tau2']);
  const src = read('limit-ma/validate/b3-3psm-direction.R'), c = calls(src);
  assert.deepEqual(c, ['weightfunct(-y, s^2, steps=c(0.025,1))']);
  // the replay test compares mu, tau2 and delta with weightr, not its Q test or its SE
  const t = read('hub/shared/tests/unit/limit-ma-3psm-direction.test.mjs');
  assert.match(t, /\['mu', 'tau2', 'delta'\]\.map\(q => Math\.abs\(a\.values\[q\] - x\.weightr\[q\]\)\)/);
});

test('Andrews-Kasy validation fixture: weightr run on sorted steps, parameters and log-likelihood only', () => {
  const fx = JSON.parse(read('hub/shared/tests/unit/andrews-kasy-r-validation.json'));
  const withW = fx.cases.filter((c) => c.weightr);
  assert.equal(withW.length, 26);
  for (const c of withW) { assert.ok(ascending(c.steps)); assert.ok(c.steps.every((s) => s > 0 && s < 1)); }
  const fields = new Set(); withW.forEach((c) => Object.keys(c.weightr).forEach((k) => fields.add(k)));
  assert.ok([...fields].every((k) => ['tau2', 'mu', 'weights', 'logLik', 'error'].includes(k)), [...fields].join(','));
  const src = read('hub/shared/tests/unit/andrews-kasy-r-validation.R');
  assert.match(src, /steps <- sort\(pnorm\(S\$cut, lower\.tail = FALSE\)\)/);
  assert.deepEqual(calls(src), ['weightfunct(X, s^2, steps = c(steps, 1))']);
});

test('R code offered to users names weightr with sorted steps and no pval argument', () => {
  const pw = read('Pairwiseai/expert_upgrade_additions.js');
  const m = pw.match(/weightr::weightfunct\(effect = yi, v = vi, steps = c\(([^)]*)\), table = TRUE\)/);
  assert.ok(m); assert.ok(ascending(m[1].split(',').map(Number)));
  // the fixed-weights panel refuses unsorted cut-points, so its weightr line can only carry sorted ones
  assert.match(read('pubbias-tests/fixed-weights.js'), /Cut-points must be in increasing order/);
  assert.match(read('pubbias-tests/fixed-weights.js'), /# weightr::weightfunct\(yi, vi, steps = /);
});
