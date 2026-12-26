// The finder sent people to the Bucher page "when network is small and disconnected". Bucher's method subtracts two
// comparisons that share a comparator, so in a disconnected network (no shared comparator) it cannot be used.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const tree = JSON.parse(readFileSync(new URL('../../../../finder/decision-tree.json', import.meta.url), 'utf8'));
const found = [];
(function walk(x) {
  if (!x || typeof x !== 'object') return;
  if (x.app === 'bucher') found.push(x.why);
  Object.values(x).forEach(walk);
})(tree);

test('the finder names the common comparator and does not offer Bucher for a disconnected network', () => {
  assert.ok(found.length >= 1);
  for (const why of found) {
    assert.match(why, /common comparator/);
    assert.doesNotMatch(why, /when (the )?network is [^.]*disconnected/);
  }
});
