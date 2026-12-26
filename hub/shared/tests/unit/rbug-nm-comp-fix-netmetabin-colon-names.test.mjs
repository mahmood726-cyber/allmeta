// nma rare-events panel (netmetabin-panel.js): a treatment name may contain a colon.
// The panel grouped studies into designs by joining the sorted treatment names with ":". Two different designs can
// then get the same key ({"A:B", "C"} and {"A", "B:C"} both give "A:B:C"), and the Mantel-Haenszel method pooled their
// studies as one design, reading the second study's arms as the first study's treatments: wrong odds ratios, no
// message. Renaming the treatments must never change the numbers. Same class of fault as a label separator that
// also occurs inside the labels.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const NB = require('../../../../nma/netmetabin-panel.js');

const fitText = (text, opts) => { const p = NB.parse(text); assert.deepEqual(p.errors, []); return NB.fit(p.arms, opts || {}); };
const PLAIN = ['s1, AB, 10, 100', 's1, C, 5, 100', 's2, A, 20, 100', 's2, BC, 8, 100', 's3, A, 12, 100', 's3, C, 9, 100', 's4, AB, 7, 100', 's4, BC, 11, 100'].join('\n');
const COLON = PLAIN.replaceAll('AB', 'A:B').replaceAll('BC', 'B:C');
const name = (t) => t.replace('A:B', 'AB').replace('B:C', 'BC');

for (const opts of [{ method: 'MH' }, { method: 'MH', ccPooled: true }, { method: 'NCH' }]) {
  test(`treatment names with a colon give the same ${opts.method} network as plain names${opts.ccPooled ? ' (pooled correction)' : ''}`, () => {
    const a = fitText(PLAIN, opts), b = fitText(COLON, opts);
    assert.ok(a.ok && b.ok, (a.reason || '') + (b.reason || ''));
    assert.deepEqual(b.trts.map(name), a.trts);
    assert.equal(b.nDesigns, a.nDesigns, 'four studies with four different arm sets are four designs');
    let worst = 0;
    a.trts.forEach((_, i) => a.trts.forEach((__, j) => {
      if (i === j) return;
      worst = Math.max(worst, Math.abs(a.TE[i][j] - b.TE[i][j]), Math.abs(a.seTE[i][j] - b.seTE[i][j]));
    }));
    assert.ok(worst < 1e-12, `largest difference in a log odds ratio or its SE: ${worst}`);
    if (opts.method === 'MH') assert.ok(Math.abs(a.Q - b.Q) < 1e-10, `Q ${a.Q} vs ${b.Q}`);
  });
}

test('a three-arm design and a two-arm design whose names join to the same text are kept apart', () => {
  const plain = ['s1, A, 10, 100', 's1, B, 5, 100', 's1, C, 7, 100', 's2, AB, 20, 100', 's2, C, 8, 100', 's3, AB, 12, 100', 's3, A, 9, 100'].join('\n');
  const a = fitText(plain), b = fitText(plain.replaceAll('AB', 'A:B'));
  assert.ok(a.ok, a.reason); assert.ok(b.ok, b.reason);
  a.trts.forEach((_, i) => a.trts.forEach((__, j) => { if (i !== j) assert.ok(Math.abs(a.TE[i][j] - b.TE[i][j]) < 1e-12 && Math.abs(a.seTE[i][j] - b.seTE[i][j]) < 1e-12); }));
});

test('arms without events are still dropped per design when names contain a colon', () => {
  const plain = ['1, AB, 0, 100', '1, B, 5, 100', '2, B, 9, 100', '2, C, 3, 100', '3, C, 4, 100', '3, B, 6, 100'].join('\n');
  const a = fitText(plain), b = fitText(plain.replaceAll('AB', 'A:B'));
  assert.ok(a.ok && b.ok);
  assert.deepEqual(b.excluded.treatments, ['A:B']); assert.deepEqual(a.excluded.treatments, ['AB']);
  assert.ok(Math.abs(a.TE[1][0] - b.TE[1][0]) < 1e-12);
});
