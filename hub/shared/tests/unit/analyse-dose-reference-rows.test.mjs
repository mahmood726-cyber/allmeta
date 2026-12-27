// A dose-response table whose dose column has another name must not be pooled row by row.
import test from 'node:test';
import assert from 'node:assert';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const A = require('../../../../shared/analyse-my-data.js');

const table = (head, rows) => A.detect(A.parseTable([head, ...rows].join("\n")));

test('reference rows in two studies: not detected as separate studies', () => {
  const d = table('author,CTD,n,rr,lb,ub', ['A,12.5,100,1,1,1', 'A,37.5,100,4.72,3.74,5.95', 'B,2.5,100,1,1,1', 'B,7.5,100,4.07,2.86,5.78']);
  assert.strictEqual(d.type, null);
  assert.match(d.reasons[0], /dose-response table.*"dose"/);
});

test('one exact row in one study does not stop an ordinary pool', () => {
  const d = table('study,hr,lower,upper', ['A,1,1,1', 'B,0.8,0.6,1.1', 'C,0.9,0.7,1.2']);
  assert.strictEqual(d.type, 'effect-ci');
});
