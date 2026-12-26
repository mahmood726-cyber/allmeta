import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

test('shared/ma-studies-v1 toCSV neutralises formula labels/groups, numbers untouched', () => {
  const S = require('../../../../shared/ma-studies-v1.js');
  const csv = S.toCSV([{ label: '=HYPERLINK("x")', est: -0.5, se: 0.1, year: 2020, group: '@SUM(A1)', moderator: 1 },
                       { label: '-2+3', est: 0.2, se: 0.1, group: '+1' }]);
  const lines = csv.trim().split('\n');
  assert.equal(lines[1], `"'=HYPERLINK(""x"")",-0.5,0.1,2020,'@SUM(A1),1`);
  assert.equal(lines[2], `'-2+3,0.2,0.1,,'+1,`);
});
