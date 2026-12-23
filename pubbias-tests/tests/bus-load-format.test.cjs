// node --test pubbias-tests/tests/bus-load-format.test.cjs
// Contract between the shared bus and this page's strict line parser. "Load from bus" writes the studies with
// MaStudies.textareaFromStudies(..., "est-se-label"), i.e. "effect, SE, label" per line. The parser accepted a label
// only BEFORE the numbers, so every bus load was refused ("expected 2 numbers ... but found 3 fields") and no
// result was shown. Rows come from the page's own parser (extracted from index.html) and the shared bus module.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(app, 'index.html'), 'utf8');
const a = html.indexOf('// ---- Engine (unchanged from pre-retrofit) ----'), b = html.indexOf('// ---- axis state ----');
assert.ok(a > 0 && b > a, 'engine section markers not found');
const PAGE = vm.runInThisContext('(function(){"use strict";' + html.slice(a, b) + '\nreturn {parseTESE, parseBinary};})')();
const Bus = require(path.join(app, '..', 'shared', 'ma-studies-v1.js'));

const studies = [
  { label: 'Aronson 1948', est: -0.889, se: 0.571 },
  { label: 'Hart & Sutherland 1977', est: -1.585, se: 0.0976 },
  { label: 'Vandiviere 1973', est: -1.348, se: 0.4154 },
  { label: 'S4', est: 0.0123, se: 0.2 },
  { label: 'S5', est: 0.4, se: 0.3 },
];

test('text written by "Load from bus" (est-se-label) is read back as the same studies', () => {
  const text = Bus.textareaFromStudies(studies, 'est-se-label');
  const rows = PAGE.parseTESE(text);
  assert.deepStrictEqual(rows.map(r => [r.te, r.se]), studies.map(s => [s.est, s.se]));
});

test('label-first lines and unlabelled lines still parse', () => {
  assert.deepStrictEqual(PAGE.parseTESE('Smith 2020, 0.25, 0.08\n0.18, 0.10').map(r => [r.te, r.se]), [[0.25, 0.08], [0.18, 0.10]]);
});

test('a line with a numeric first and last field is still refused (no guessing)', () => {
  assert.throws(() => PAGE.parseTESE('0.25, 0.08, 7\n0.1, 0.2'), /found 3 fields/);
});

test('two labels or a non-numeric effect are still refused', () => {
  assert.throws(() => PAGE.parseTESE('A, 0.25, 0.08, B'), /found 4 fields/);
  assert.throws(() => PAGE.parseTESE('x, y, z'), /found 3 fields|not a number/);
});
