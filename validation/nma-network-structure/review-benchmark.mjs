// Synthetic 500-treatment / 2000-trial benchmark, with fresh independent parity.
// Run: node validation/nma-network-structure/review-benchmark.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const api = createRequire(import.meta.url)('../../shared/nma-network-structure.js');
const oracle = spawnSync(process.env.PYTHON || 'python',
  ['-I', fileURLToPath(new URL('review-oracle.py', import.meta.url)), '--benchmark'],
  { encoding: 'utf8', timeout: 60000, maxBuffer: 16 * 1024 * 1024 });
assert.equal(oracle.status, 0, oracle.error?.message || oracle.stderr);
const data = JSON.parse(oracle.stdout), fixture = data.cases[0];
const timings = [];
let result;
for (let i = 0; i < 5; i++) {
  const start = performance.now();
  result = api.analyse(fixture.trials);
  timings.push(performance.now() - start);
}
assert.equal(result.summary.treatments, 500);
assert.equal(result.summary.trials, 2000);
let numericChecks = 0, maxAbsoluteError = 0;
function compare(actual, expected, path = '') {
  if (typeof expected === 'number') {
    assert.ok(Number.isFinite(actual), path);
    const error = Math.abs(actual - expected);
    numericChecks++;
    maxAbsoluteError = Math.max(maxAbsoluteError, error);
    assert.ok(error <= 1e-10, `${path}: ${actual} vs ${expected}`);
  } else if (expected && typeof expected === 'object') {
    for (const key of Object.keys(expected)) compare(actual[key], expected[key], `${path}.${key}`);
  } else assert.equal(actual, expected, path);
}
compare(result, fixture.expected);
console.log(JSON.stringify({ node: process.version, python: data.python, networkx: data.networkx,
  seed: data.seed, treatments: 500, trials: 2000, arms: result.summary.arms,
  distinctComparisons: result.summary.distinctComparisons, timingsMs: timings,
  medianMs: [...timings].sort((a, b) => a - b)[2],
  numericChecks, maxAbsoluteError, memoryAfterRuns: process.memoryUsage(),
  note: 'Five sequential full profiles including distance matrices; cold first run retained. Memory is a post-run process snapshot, not a peak or per-call allocation.' }, null, 2));
