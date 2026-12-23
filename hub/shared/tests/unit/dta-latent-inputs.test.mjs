import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const L = createRequire(import.meta.url)('../../../../dta-glmm/latent.js');
// Synthetic count fixture for input validation, not clinical evidence.
const data = { y11: [20, 15, 30], y10: [3, 6, 2], y01: [4, 5, 8], y00: [70, 80, 60] };

test('latent fitter rejects trailing counts instead of silently discarding them', () => {
  const mismatched = { ...data, y10: [...data.y10, 999], y01: [...data.y01, 999], y00: [...data.y00, 999] };
  assert.throws(() => L.fit(mismatched, 'norm', 1, { mode: 'r' }), /same length/i);
});

test('latent fitter requires equal lengths for every count column in both modes', () => {
  for (const column of Object.keys(data)) {
    for (const values of [data[column].slice(0, 2), [...data[column], 999]]) {
      for (const mode of ['r', 'stable']) {
        assert.throws(() => L.fit({ ...data, [column]: values }, 'norm', 1, { mode }), /same length/i,
          `${column}, length ${values.length}, ${mode}`);
      }
    }
  }
});
