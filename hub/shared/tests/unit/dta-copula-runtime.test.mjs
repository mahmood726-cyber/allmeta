import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const engine = require.resolve('../../../../dta-glmm/copula.js');

test('near-zero-variance beta fit completes or explicitly refuses the numerical boundary within fifteen seconds', () => {
  // Synthetic four-study reproduction supplied by review, not research data.
  const result = spawnSync(process.execPath, ['-e', `
    const C = require(${JSON.stringify(engine)});
    const d = { TP: [80,81,79,80], FN: [20,19,21,20], FP: [10,11,9,10], TN: [90,89,91,90] };
    try {
      const fit = C.fit(d, 'beta', 'bvn');
      if (!Number.isFinite(fit.logLik) || !fit.atLimit || fit.se !== null) process.exit(2);
    } catch (e) {
      if (!/near-zero.*variance|variance.*numerical boundary/i.test(e.message)) throw e;
    }
  `], { encoding: 'utf8', timeout: 15000 });
  assert.equal(result.error, undefined, `fit exceeded fifteen seconds: ${result.error}`);
  assert.equal(result.status, 0, result.stderr);
});

test('fit respects an elapsed-time budget and returns no partial fit', () => {
  const C = require(engine);
  const d = { TP: [20,7,12,8], FN: [5,2,2,5], FP: [3,3,1,4], TN: [40,21,30,20] };
  assert.throws(() => C.fit(d, 'norm', 'bvn', { maxTimeMs: .001 }), /time limit/i);
});
