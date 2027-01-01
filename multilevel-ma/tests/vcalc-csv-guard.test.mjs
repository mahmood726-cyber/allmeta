// A study named like a spreadsheet formula must stay text in the downloaded matrices.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const V = createRequire(import.meta.url)('../vcalc.js');

test('matrix CSV: study names that start like a formula are kept as text, others are unchanged', () => {
  for (const bad of ['=1+1', '+A1', '-A1', '@SUM(A1)']) {
    const text = V.csvMatrix([{ cluster: bad }, { cluster: 'Smith "2020"' }], { V: [[1, 0], [0, 2]], R: [[1, 0], [0, 1]] }, 'V');
    assert.equal(text, `covariance,"'${bad} #1","Smith ""2020"" #2"\n"'${bad} #1",1,0\n"Smith ""2020"" #2",0,2\n`);
  }
});
