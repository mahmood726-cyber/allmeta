// vibration-of-effects: fault found by break-testing PR #1148 with new inputs.
// A header with the same column name twice was accepted: a repeated tag column silently took the values of the LAST
// one (an inclusion factor then filtered on a column the user may not have meant), and a repeated yi / ai column
// silently used the FIRST. Both are now refused with the column named.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const V = require(path.join(here, '..', '..', '..', '..', 'shared', 'vibration-of-effects.js'));

test('a repeated tag column is refused, not read from the last one', () => {
  const txt = 'study,yi,vi,g,g\na,0.1,0.01,x,y\nb,0.2,0.01,x,x\nc,0.3,0.02,y,y';
  assert.throws(() => V.parseTable(txt), /column "g".*(twice|more than once)/i);
});

test('a repeated effect or count column is refused (any letter case), not read from the first one', () => {
  assert.throws(() => V.parseTable('study,yi,vi,YI\na,0.1,0.01,0.5\nb,0.2,0.01,0.6'), /column "YI".*(twice|more than once)/i);
  assert.throws(() => V.parseTable('study,ai,n1i,ci,n2i,ai\na,1,10,2,10,3\nb,3,20,5,20,4'), /column "ai".*(twice|more than once)/i);
});

test('tag columns that differ only in letter case stay two columns', () => {
  const d = V.parseTable('study,yi,vi,Era,era\na,0.1,0.01,x,y\nb,0.2,0.01,x,x\nc,0.3,0.02,y,y');
  assert.deepEqual(d.tagColumns, ['Era', 'era']);
  assert.equal(d.rows[0].tags.Era, 'x');
  assert.equal(d.rows[0].tags.era, 'y');
});
