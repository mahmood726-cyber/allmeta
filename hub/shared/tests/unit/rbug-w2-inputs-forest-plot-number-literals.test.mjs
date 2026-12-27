// forest-plot row reader: only decimal numbers are data. Before: Number() read the cell "0x10" as 16, "0b11" as 3
// and "0o17" as 15, so a mistyped or pasted code-style cell was pooled as a study effect or SE with no message
// (FE pooled 3.34 on the page example). Same class as R input-handling faults (metafor M32-M34, netmeta 82,
// 103): a value the user did not type is analysed silently.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../../../../forest-plot/index.html', import.meta.url), 'utf8');
const start = html.indexOf('function parseStudies(text)');
const end = html.indexOf('// Two-sided 95% t-quantile');
const parseStudies = new Function(html.slice(start, end) + '; return parseStudies;')();
const good = 'S2, -0.40, 0.25\nS3, -0.10, 0.10\nS4, -0.20, 0.15';

test('hexadecimal, binary and octal literals are not numbers here: the analysis is blocked and the line named', () => {
  for (const bad of ['0x10', '0X1f', '0b11', '0B1', '0o17', '0O7']) {
    for (const row of ['S5, ' + bad + ', 0.22', 'S5, 0.3, ' + bad]) {
      const r = parseStudies(good + '\n' + row);
      assert.equal(r.studies.length, 0, `"${row}" must not be pooled`);
      assert.match(r.warnings.join(' | '), /Line 4: estimate and SE must be complete finite numbers/);
    }
  }
});

test('other incomplete cells stay blocked, and complete decimal numbers are still read', () => {
  for (const bad of ['0.5abc', '1e', '1_000', '0.5.1', '1/2', 'Infinity', '--0.5', '', 'NA']) {
    const r = parseStudies(good + '\nS5, ' + bad + ', 0.22');
    assert.equal(r.studies.length, 0, `"${bad}"`); assert.match(r.warnings.join(' | '), /Line 4/);
  }
  const r = parseStudies('A, +.5, 1e-1\nB, -2E-1, .25\nC, 5., 0.3\nD, 1e0, 2E-1');
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(r.studies.map(s => [s.est, s.se]), [[0.5, 0.1], [-0.2, 0.25], [5, 0.3], [1, 0.2]]);
});
