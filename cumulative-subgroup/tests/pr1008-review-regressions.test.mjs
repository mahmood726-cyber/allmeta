import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../shared/ma-core.js');
const C = require('../cumulative-estimators.js');
const opts = { method: 'ML', ci: 'classic', order: 'row' };
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const piece = (a, b) => html.slice(html.indexOf(a), html.indexOf(b, html.indexOf(a)));
const ctx = vm.createContext({});
vm.runInContext(piece('    function parseStudies(text) {', '    // ---- Pooling ----') +
  piece('    function rScript(studies, state', '    function loadSaved()'), ctx);

for (const [name, input, count] of [
  ['space before separator', 'A, -0,22 , 0.14\nB, -0,30 , 0.12\nC, -0,18 , 0.10', 3],
  ['tab-separated scientific notation', 'A\t-2,2E-1\t1,4E-1', 1],
  ['semicolon-separated scientific notation', 'A;-2,2e-1;1,4e-1', 1],
  ['comma-separated scientific notation', 'A, -2,2E-1 , 1.4E-1', 1],
]) {
  test(`decimal comma with ${name} warns in parser and exports`, () => {
    const parsed = ctx.parseStudies(input);
    assert.equal(parsed.studies.length, count);
    for (let line = 1; line <= count; line++) {
      const note = new RegExp(`Line ${line}: .*decimal comma.*write decimals with a point`);
      assert.match(parsed.warnings.join('\n'), note);
      assert.match(ctx.withInputNotes({}, parsed.warnings).input_warnings.join('\n'), note);
      assert.match(ctx.rScript(parsed.studies, { view: 'cumulative' }, parsed.warnings), note);
    }
  });
}

test('decimal-point scientific notation and whole-number CSV do not warn', () => {
  for (const input of ['A\t-2.2E-1\t1.4E-1', 'A,1,2,2001', '"Trial -2,2E-1", -0.22, 0.14']) {
    assert.doesNotMatch(ctx.parseStudies(input).warnings.join('\n'), /decimal comma/);
  }
});

// Synthetic numerical regression: translating this two-study profile cannot add maxima.
test('ML maxima survive a common offset without roundoff roots near zero', () => {
  const v = [0.01 ** 2, 0.028284271247461905 ** 2];
  const y = [500, 500.0675];
  const centered = C.likelihoodMaxima([0, y[1] - y[0]], v, false);
  const maxima = C.likelihoodMaxima(y, v, false);
  assert.equal(centered.length, 1);
  assert.equal(maxima.length, 1, JSON.stringify(maxima));
  assert.ok(Math.abs(maxima[0] - centered[0]) < 1e-12);
  const studies = y.map((yi, i) => ({ yi, vi: v[i] }));
  const result = C.analyze(studies, opts);
  assert.equal(result.steps[1].lik_maxima, 1);
  const rows = C.csv(result).trim().split('\r\n').map(row => JSON.parse('[' + row + ']'));
  assert.equal(rows[2][rows[0].indexOf('lik_maxima')], '1');
  assert.doesNotMatch(C.rCode(studies, opts), /likelihood has .*maxima|tau2.init/);
});

test('three detected ML maxima are not described as exactly two in R export', () => {
  const y = [0.92, 0.97, 9.48, 3.64, 1.10], se = [0.085, 0.108, 1.139, 0.858, 0.036];
  const studies = y.map((yi, i) => ({ yi, vi: se[i] ** 2 }));
  const result = C.analyze(studies, opts);
  assert.equal(result.steps[4].lik_maxima, 3);
  const code = C.rCode(studies, opts);
  assert.match(code, /likelihood has (?:3|three|multiple) maxima/);
  assert.doesNotMatch(code, /likelihood has two maxima/);
  assert.match(code, /c\(5, /);
});
