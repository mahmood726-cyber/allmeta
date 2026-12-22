import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    function parseStudies(text) {');
const end = html.indexOf('    // ---- Pooling ----', start);
const parse = vm.runInNewContext('(' + html.slice(start, end).trim() + ')');

for (const [name, space] of [['NBSP', '\u00a0'], ['narrow NBSP', '\u202f']]) {
  test(`decimal commas separated by ${name} warn on each affected row`, () => {
    const result = parse(`A,${space}-0,22,${space}0,14\nB,${space}-0,30,${space}0,12\nC,${space}-0,18,${space}0,10`);
    // The existing parser preserves the positional reading, but must never do so silently.
    assert.equal(result.studies.length, 3);
    for (let line = 1; line <= 3; line++) {
      assert.match(result.warnings.join('\n'), new RegExp(`Line ${line}: .*decimal comma.*write decimals with a point`));
    }
  });
}

test('non-breaking separators with decimal points remain ordinary CSV', () => {
  const result = parse('A,\u00a0-0.22,\u00a00.14\nB,\u202f-0.30,\u202f0.12');
  assert.deepEqual(Array.from(result.studies, s => [s.est, s.se]), [[-0.22, 0.14], [-0.30, 0.12]]);
  assert.equal(result.warnings.length, 0);
});
