// A patient censored exactly at a curve point belongs to the piece that starts there, in any unit of time.
// Dividing before multiplying in the censoring times lost this on times such as 2,000,000 (rounding).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

for (const file of ['shared/survival-reconstruction.js', 'shared/vendor/registry-ipd/engine.js']) {
  test(`${file}: the unit of time does not move patients across a curve point`, () => {
    const { guyotCore } = require(`../../../../${file}`)._;
    for (const unit of [1, 1e6]) {
      const r = guyotCore([0, 1, 2, 3, 4].map((t) => t * unit), [1, 0.9705, 0.91, 0.76, 0.58], [0, 2, 4].map((t) => t * unit), [99, 67, 47]);
      assert.deepEqual(Array.from(r.d), [0, 3, 4, 10, 11], `events, unit ${unit}`);
      assert.deepEqual(Array.from(r.cen), [14, 15, 3, 3, 36], `censored, unit ${unit}`);
    }
  });
}
