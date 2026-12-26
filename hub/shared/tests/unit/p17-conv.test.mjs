// Converter for correlation-ma (correlation-ma/conv-core.js): t, F(1, df2) and d to r and n against
// psychmeta 2.7.0 convert_es(output_es = "r") (p17-conv-reference.R -> p17-conv-reference.json, 98 inputs),
// and the spreadsheet reader that turns uploaded CSV / semicolon / tab files into data-box lines.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../../../../correlation-ma/conv-core.js');
const ref = JSON.parse(readFileSync(new URL('./p17-conv-reference.json', import.meta.url)));
const TOL = 1e-10;

test('reference corpus is the full set', () => {
  assert.equal(ref.cases.length, 98);
  for (const t of ['t', 'F', 'd2', 'dN']) assert.ok(ref.cases.some((c) => c.type === t), t);
});

for (const [i, c] of ref.cases.entries()) {
  test(`psychmeta convert_es ${c.type} #${i}: ${c.es}`, () => {
    const line = c.type === 't' ? `S${i}, t, ${c.es}, ${c.a}`
      : c.type === 'F' ? `S${i}, F, ${c.es}, ${c.a}`
      : c.type === 'd2' ? `S${i}, d, ${c.es}, ${c.a}, ${c.b}` : `S${i}, d, ${c.es}, ${c.a}`;
    const out = C.convert(line);
    assert.equal(out.error, undefined, line + ' -> ' + out.error);
    assert.ok(Math.abs(out.r - c.r) <= TOL, `${line}: r ${out.r} vs psychmeta ${c.r}`);
    assert.equal(out.n, c.n, `${line}: n`);
    assert.equal(out.line, `S${i}, ${out.r}, ${out.n}`);
    if (c.type === 'dN') assert.equal(out.assumed, true);
  });
}

test('negative direction for F and refusals', () => {
  assert.ok(C.convert('A, -F, 5, 40') === null || C.convert('A, -F, 5, 40').error, 'a sign on the letter is not a number');
  assert.ok(C.convert('A, F, -5, 40').r < 0);
  assert.match(C.convert('A, t, 2').error, /df/);
  assert.match(C.convert('A, t, 2, 1').error, /df must be above 1/);
  assert.match(C.convert('A, d, 0.4, 2').error, /too small/);
  assert.match(C.convert('A, d, 0.4, 0, 30').error, /positive/);
  assert.match(C.convert('A, z, 0.4, 30').error, /needs label/);
  assert.equal(C.convert('# comment'), null);
  assert.equal(C.convert('Smith, Jones (2010), t, 2.5, 30').label, 'Smith, Jones (2010)');
});

test('parseTable: header names, any column order, quoted labels', () => {
  const p = C.parseTable('n,Study,r\n120,"Smith, 2010",0.31\n85,Lee 2012,-0.12\n');
  assert.equal(p.sep, ',');
  assert.deepEqual(p.lines, ['Smith, 2010, 0.31, 120', 'Lee 2012, -0.12, 85']);
  assert.deepEqual(p.rejected, []);
});

test('parseTable: semicolon file with decimal commas, and a bad row reported', () => {
  const p = C.parseTable('author;ri;ni\nA;0,25;40\nB;x;50\nC;-0,1;60\n');
  assert.equal(p.sep, ';');
  assert.deepEqual(p.lines, ['A, 0.25, 40', 'C, -0.1, 60']);
  assert.equal(p.rejected.length, 1);
  assert.equal(p.rejected[0].row, 3);
});

test('parseTable: tab separated without header uses the first three columns', () => {
  const p = C.parseTable('A\t0.2\t50\textra\nB\t0.3\t60\n');
  assert.equal(p.sep, '\t');
  assert.deepEqual(p.lines, ['A, 0.2, 50', 'B, 0.3, 60']);
});

test('parseTable: header that does not name r and n is refused, not read as a study', () => {
  const p = C.parseTable('first,second,third\nA,0.2,50\n');
  assert.equal(p.lines.length, 0);
  assert.match(p.rejected[0].reason, /header/);
});
