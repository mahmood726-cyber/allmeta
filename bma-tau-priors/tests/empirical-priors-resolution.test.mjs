import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../empirical-priors.js');

test('unresolved concentrated posterior is refused instead of returning incorrect uncertainty', () => {
  // Constructed regression input, not a research dataset. Independent adaptive
  // integration of V^(-(k-1)/2) exp(-k*0.2^2/(2*V)) times the general Turner
  // prior in base R gives tau SD 0.001633360067. The unchecked grid gives
  // 0.001724097788 and its nominal 95% interval has only 93.914% probability.
  const y = Array.from({ length: 10000 }, (_, i) => i % 2 ? 0.2 : -0.2);
  assert.throws(() => E.posterior(y, Array(y.length).fill(0.01), E.turner()),
    (error) => error.refusal === true && /quadrature resolution/i.test(error.message));
});

test('validation documentation distinguishes the exported Rhodes tolerance from stored comparisons', () => {
  const code = E.rCode([{ yi: -0.5, vi: 0.04 }, { yi: -0.1, vi: 0.06 },
    { yi: -0.8, vi: 0.09 }, { yi: 0.2, vi: 0.05 }, { yi: -0.35, vi: 0.03 }], E.rhodes());
  const exported = code.match(/^fit <- .*rel\.tol\.integrate = (\S+)\)/m)[1];
  assert.equal(exported, '1e-5');
  const ref = require('../validate/empirical-priors-reference.json');
  assert.equal(ref.rhodes_tol.length, 52);
  assert.ok(ref.rhodes_tol.every((fit) => fit['rel.tol.integrate'] === 1e-6));
  const doc = readFileSync(new URL('../validate/README-empirical-priors.md', import.meta.url), 'utf8');
  assert.ok(doc.includes(`| Exported Rhodes R setting | \`rel.tol.integrate = ${exported}\` |`));
  assert.match(doc, /The 52 stored comparisons at `1e-6` do not validate the exported `1e-5` setting\./);
});
