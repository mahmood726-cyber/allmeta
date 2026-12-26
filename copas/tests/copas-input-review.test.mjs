/**
 * copas-input-review.test.mjs -- findings of the independent review of P21 parity batch 1
 * (shared/copas-input.js), each pinned as the requirement it breaks.
 *
 *   node --test copas/tests/copas-input-review.test.mjs      (from the repo root)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
globalThis.AlmCopasCore = require(path.join(HERE, '..', '..', 'shared', 'copas-core.js'));
const CI = require(path.join(HERE, '..', '..', 'shared', 'copas-input.js'));

// Requirement (batch-1 PREREG section 3): "CI mode: lower > upper on any row refuses the whole
// conversion (R stops)". A ratio-scale row whose limits are also non-positive must not escape that
// rule by being refused as a single row first.
test('review P2a: lower > upper refuses the whole conversion even when a ratio limit is non-positive', () => {
  for (const ratio of [true, false]) {
    const res = CI.convert('1.2, 1.1, 2.5\n1.5, 2, -0.5', { mode: 'ci', level: 0.95, ratio });
    assert.ok(res.refused, `ratio=${ratio}: conversion was not refused (${JSON.stringify(res.rows)})`);
    assert.match(res.refused, /line 2/);
    assert.match(res.refused, /lower limit above upper limit/);
    assert.deepEqual(res.lines, []);
  }
});

// Requirement: the label recorded for a converted row (conversion table and export) is the label the
// study list will show for the line written from it -- one label, not two.
test('review P2b: a converted label equals the label the written study line yields', () => {
  const cases = [
    ['ci', '0.2, 0.1, 0.3, ,Smith', 'Smith'],
    ['ci', '0.2,0.1,0.3,,Smith 2001', 'Smith 2001'],
    ['binary', '1,10,2,10, , Jones', 'Jones'],
    ['binary', '1,10,2,10,Trial 3, arm A', 'Trial 3, arm A'],
  ];
  for (const [mode, line, want] of cases) {
    const res = CI.convert(line, mode === 'ci' ? { mode, level: 0.95, ratio: false } : { mode, sm: 'OR' });
    assert.equal(res.refused, null, line);
    const row = res.rows[0];
    assert.equal(row.state, 'ok', line);
    assert.equal(row.label, want, `${line}: recorded label`);
    assert.equal(CI.lineLabel(res.lines[0]), want, `${line}: label of the written line ${res.lines[0]}`);
  }
});
