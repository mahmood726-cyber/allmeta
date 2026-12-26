// pubbias-tests fail-safe N, Rosenthal with Fisher pooling. The panel follows metafor's fsn(pool = "fisher"): it
// combines each study's one-sided p-value of |z|. Such a p-value is never above 0.5, so -2 * sum(log p) is far too
// large when there is no effect and the pooled "observed significance level" is not a calibrated p-value: for 10
// studies with no true effect it is below 0.05 about 6 times in 10 (Stouffer pooling, a one-sided test in the observed
// direction, is below 0.05 one time in 10, as designed). The number itself equals R's; the page must say what it is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const F = require('../../../../pubbias-tests/fsn.js');

function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function nullRate(pool, reps) {
  const u = rng(7), z = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
  let sig = 0;
  for (let r = 0; r < reps; r++) {
    const y = [], v = [];
    for (let i = 0; i < 10; i++) { v.push(0.04); y.push(0.2 * z()); }
    if (F.fsn(y, v, { pool }).pval < 0.05) sig++;
  }
  return sig / reps;
}

test('what the two poolings do when there is no effect (10 studies, 2,000 simulated sets)', () => {
  const fisher = nullRate('fisher', 2000), stouffer = nullRate('stouffer', 2000);
  assert.ok(stouffer > 0.07 && stouffer < 0.13, 'Stouffer: one-sided in the observed direction, 10%: ' + stouffer);
  assert.ok(fisher > 0.5, 'Fisher pooling of |z| p-values, as metafor: ' + fisher);
});

test('a Fisher result carries a plain caution; a Stouffer result does not', () => {
  const y = [0.25, 0.18, 0.40, 0.30, 0.12], v = [0.0064, 0.01, 0.0225, 0.0081, 0.0049];
  const f = F.fsn(y, v, { pool: 'fisher' }), s = F.fsn(y, v, { pool: 'stouffer' });
  assert.equal(typeof f.caution, 'string');
  assert.match(f.caution, /never above 0\.5/); assert.match(f.caution, /not a calibrated/);
  assert.equal(s.caution, undefined);
  for (const type of ['Binomial', 'Orwin', 'Rosenberg', 'General']) assert.equal(F.fsn(y, v, { type }).caution, undefined);
});

test('the panel shows the caution with the result', () => {
  const ui = require('node:fs').readFileSync(new URL('../../../../pubbias-tests/fsn-ui.js', import.meta.url), 'utf8');
  assert.match(ui, /result\.caution/);
});

// Decision for the owner, not made here: whether Fisher pooling should use directional one-sided p-values (calibrated,
// but then the number no longer equals metafor's fsn(pool = "fisher")).
test('Fisher pooling is calibrated when there is no effect', { todo: 'needs a decision: calibrated pooling would no longer equal metafor' }, () => {
  assert.ok(nullRate('fisher', 2000) < 0.13);
});
