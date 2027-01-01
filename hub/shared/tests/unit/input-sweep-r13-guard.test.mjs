// shared/input-guard.js: "Std err (log)" / "Standard error (log scale)" are SE headings like "SE (log)" already was.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
globalThis.window = globalThis;
const require = createRequire(import.meta.url);
require('../../../../shared/input-guard.js');
const G = globalThis.AlmInputGuard;
test('an SE heading with a unit in brackets is read as an SE, whatever the spelling', () => {
  for (const h of ['SE (log)', 'Std err (log)', 'Std. Error (log scale)', 'Standard error (log HR)', 'sei (ln)'])
    assert.equal(G.roleOf(h), 'se', h);
});
test('the swapped-column guard now fires for "Std err (log)" before the estimate', () => {
  const r = G.check('study,Std err (log),estimate\nA,0.1,0.8\nB,0.2,0.6');
  assert.ok(r.problems.length > 0 && /before the estimate/.test(r.problems.join(' ')), JSON.stringify(r.problems));
});
test('correct order with the same headings passes; a study column named like an SE word is not read as one', () => {
  assert.equal(G.check('study,estimate,Std err (log)\nA,0.8,0.1\nB,0.6,0.2').problems.length, 0);
  assert.equal(G.roleOf('Study'), null);
});
