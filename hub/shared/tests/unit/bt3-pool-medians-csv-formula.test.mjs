// quantile-ma, "Pooling medians" CSV: a study label that starts with = + @ or - is run as a formula by spreadsheets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const E = createRequire(import.meta.url)('../../../../quantile-ma/pool-medians.js');

test('labels that a spreadsheet would run as a formula are written as text; other labels and numbers are unchanged', () => {
  const labels = ['=HYPERLINK("http://x")', '+1+1', '@SUM(A1)', '-2+3', 'Smith-Jones 2019', '-5'];
  const rows = E.parse('study\tmed\n' + labels.map((l, i) => l + '\t' + (i - 2)).join('\n')).rows;
  assert.deepEqual(rows.map((r) => r.label), labels, 'the page itself keeps the labels as typed');
  const lines = E.csv(E.analyse(rows, { method: 'mm' })).split('\n').filter((l) => l.startsWith('study,'));
  const cells = ['"\'=HYPERLINK(""http://x"")"', '"\'+1+1"', '"\'@SUM(A1)"', '"\'-2+3"', '"Smith-Jones 2019"', '"-5"'];
  assert.equal(lines.length, 6);
  lines.forEach((l, i) => assert.ok(l.startsWith('study,' + cells[i] + ',' + (i - 2) + ','), l));
});
