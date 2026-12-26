import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { page } from './p17-review-harness.mjs';
const require = createRequire(import.meta.url);
const C = require('../../../../correlation-ma/conv-core.js');
const hashCSV = 'study,r,n\n#A,0.8,100\nB,0.2,100\nC,0.3,100';

test('CSV rejects a comment-prefixed label explicitly instead of emitting an ignored row', () => {
  const p = C.parseTable(hashCSV);
  assert.deepEqual(p.lines, ['B, 0.2, 100', 'C, 0.3, 100']);
  assert.equal(p.rejected.length, 1);
  assert.equal(p.rejected[0].row, 2);
  assert.match(p.rejected[0].reason, /label.*#.*comment/i);
});

test('file import reports the actual loaded count and names the rejected hash label', () => {
  const p = page();
  p.window.AlmCorrConvUI.loadFile('hash.csv', hashCSV); p.flush();
  const accepted = p.window._almLastCorrMA().studies;
  assert.deepEqual(Array.from(accepted, s => s.label), ['B', 'C']);
  const msg = p.node('alm-conv-filemsg').innerHTML;
  assert.match(msg, /Loaded 2 rows/);
  assert.match(msg, /Row 2.*#A.*not loaded/);
});

test('file containing only comment-prefixed labels leaves previous data intact with a rejection', () => {
  const p = page();
  p.input('f-data', 'B,0.2,100\nC,0.3,100');
  p.window.AlmCorrConvUI.loadFile('hash.csv', 'study,r,n\n"  #A",0.8,100'); p.flush();
  assert.equal(p.node('f-data').value, 'B,0.2,100\nC,0.3,100');
  assert.match(p.node('alm-conv-filemsg').innerHTML, /Nothing loaded.*#A.*not loaded/s);
});

for (const [label, csv, sep] of [
  ['Smith; Jones', '"Smith; Jones",0.4,50\nB,0.2,60', ','],
  ['Smith; "Jones"', '"Smith; ""Jones""",0.4,50\nB,0.2,60', ','],
  ['Smith; Jones', '\ufeff\n"Smith;\nJones",0.4,50\nB,0.2,60', ','],
  ['Smith Jones', '"Smith\tJones",0.4,50\nB,0.2,60', ','],
  ['Smith Jones', '"Smith\tJones";0,4;50\nB;0,2;60', ';'],
]) {
  test(`quoted delimiters do not select the separator: ${JSON.stringify(csv)}`, () => {
    const p = C.parseTable(csv);
    assert.equal(p.sep, sep);
    assert.deepEqual(p.lines, [`${label}, 0.4, 50`, 'B, 0.2, 60']);
    assert.deepEqual(p.rejected, []);
  });
}
