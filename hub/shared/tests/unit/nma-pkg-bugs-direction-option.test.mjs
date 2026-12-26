// The direction of benefit for rankings must be one of the two documented values; anything else is refused.
//
// Class: a ranking direction of the wrong type is silently read as the other direction (reported for gemtc,
// critical row G03 of the 23 Dec 2026 audit: rank.probability() with direction -1L). The nma page chooses the
// direction from a two-option list, and its JSON import refuses an unknown value, so the page did not show the
// fault. The engine behind it (AlmNmaMultiarm.analyse) and the displays panel (rankogram) did: smallValues
// "Undesirable", "bad", -1 or false ranked with small values desirable and returned P-scores the wrong way round.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const NM = require('../../../../shared/nma-multiarm-v1.js');
globalThis.AlmNmaMultiarm = NM;
globalThis.AlmTail = require('../../../../shared/upper-tail.js');
require('../../../../nma/displays-panel.js');
const D = globalThis.AlmNmaDisplays;

const rows = [['s1', 'A', 'B', -0.5, 0.2], ['s2', 'A', 'C', -0.9, 0.25], ['s3', 'B', 'C', -0.2, 0.22], ['s4', 'A', 'B', -0.1, 0.3]]
  .map(r => ({ study: r[0], t1: r[1], t2: r[2], est: r[3], se: r[4] }));

test('the two documented directions give complementary P-scores; the default is "desirable"', () => {
  const d = NM.analyse(rows, { smallValues: 'desirable' }), u = NM.analyse(rows, { smallValues: 'undesirable' }), dflt = NM.analyse(rows);
  assert.ok(d.ok && u.ok && dflt.ok);
  d.pscore.random.forEach((p, i) => assert.ok(Math.abs(p + u.pscore.random[i] - 1) < 1e-12));
  assert.deepEqual(dflt.pscore, d.pscore);
  assert.ok(d.pscore.random[2] > d.pscore.random[0], 'C (smallest effect) ranks first when small values are desirable');
});

for (const bad of ['Undesirable', 'bad', 'larger', -1, 1, false, '']) {
  test(`smallValues ${JSON.stringify(bad)} is refused, not read as "desirable"`, () => {
    const a = NM.analyse(rows, { smallValues: bad });
    assert.equal(a.ok, false);
    assert.match(a.error, /unknown smallValues/);
    assert.throws(() => D.rankogram(['A', 'B', 'C'], [[0, 1, 2], [-1, 0, 1], [-2, -1, 0]], [[0, 1, 1], [1, 0, 1], [1, 1, 0]], { smallValues: bad }), /smallValues/);
  });
}
