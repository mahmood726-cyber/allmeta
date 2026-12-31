import test from 'node:test';
import assert from 'node:assert/strict';
import {harness} from './numerics-harness.mjs';
const base = 'A,B,0.2,0.1,S1\nB,C,0.3,0.1,S2\nA,C,0.5,0.1,S3';
test('Unicode minus retains the fourth contrast and its inconsistency', () => {
  const {c} = harness();
  const rows = c.parse(base + '\nA,C,−0.5,0.1,S4');
  assert.equal(rows.length, 4);
  assert.equal(rows[3].te, -0.5);
  // Indirect A-C = .2+.3, direct mean = (.5-.5)/2;
  // variance of their difference = .1²+.1²+.1²/2.
  const expected = ((.2+.3)-(.5-.5)/2)**2 / (.1**2+.1**2+.1**2/2);
  assert.ok(Math.abs(c.dbt(rows, 0).Q - expected) < 1e-6);
});
for (const row of ['A,C,1,234.5,0.2,S4', 'A,C,NA,0.1,S4']) {
  test('invalid row refuses analysis with a visible count and reason: ' + row, () => {
    const {c, elements} = harness();
    elements.get('src').value = base + '\n' + row;
    c.run();
    assert.match(elements.get('dbt').textContent, /1 row/i);
    assert.match(elements.get('dbt').textContent, /row 4/i);
    assert.match(elements.get('dbt').textContent, /field|number|numeric/i);
  });
}

test('a heading on the first line is not a rejected row', () => {
  const {c} = harness();
  const rows = c.parse('treat1,treat2,TE,seTE,studlab\n' + base);
  assert.equal(rows.length, 3);
  assert.equal(rows.inputIssues, undefined);
});
