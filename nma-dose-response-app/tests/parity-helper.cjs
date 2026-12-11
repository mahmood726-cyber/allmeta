const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
exports.load = function (slug) {
  const ctx = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', `parity-${slug}.js`), 'utf8'), ctx);
  return ctx.NmaParity;
};
exports.fixture = slug => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', `parity-${slug}.json`), 'utf8'));
// Closed-form metric: |app - R| / max(1, |R|) <= 1e-6.
exports.compare = function compare(actual, expected) {
  if (Array.isArray(expected)) {
    assert.equal(actual.length, expected.length);
    return Math.max(0, ...expected.map((x,i) => compare(actual[i],x)));
  }
  if (expected === 'Inf') { assert.equal(actual, Infinity); return 0; }
  if (expected === 'NA') { assert.equal(actual, null); return 0; }
  if (typeof expected === 'string') { assert.equal(actual, expected); return 0; }
  const diff = Math.abs(actual - expected) / Math.max(1, Math.abs(expected));
  assert.ok(diff <= 1e-6, `${actual} != ${expected}; relative difference ${diff}`);
  return diff;
};
