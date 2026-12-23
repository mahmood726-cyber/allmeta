// Windows checkouts must not turn tracked sources into CRLF. Several tests slice page HTML/JS by '\n'
// delimiters (e.g. bayesian-ma-r-validation.test.mjs grab()); with CRLF the slice is empty and the test
// fails with "ReferenceError: posterior is not defined". `*.html text` alone follows core.eol, which
// is CRLF on Windows even with core.autocrlf=false, so the working tree needs an explicit eol=lf.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const attr = (name, file) =>
  execFileSync('git', ['check-attr', name, '--', file], { cwd: root, encoding: 'utf8' }).trim().split(': ').pop();

const mustBeLf = [
  'bayesian-ma/index.html', 'x/y.html', 'x/y.mjs', 'x/y.js', 'x/y.R', 'x/y.json', 'x/y.css', 'x/y.md',
  'x/y.py', 'x/y.sh',
];
for (const f of mustBeLf) {
  test(`${f}: eol attribute is lf`, () => assert.equal(attr('eol', f), 'lf'));
}
for (const f of ['x/plotly-2.35.0.min.js', 'x/y.umd.min.js', 'shared/vendor/a.js', 'x/y.pdf']) {
  test(`${f}: stays binary (no eol conversion)`, () => assert.equal(attr('binary', f) === 'set' || attr('text', f) === 'unset', true));
}
