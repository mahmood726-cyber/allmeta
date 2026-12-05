// [B4] poth/: a decimal-comma list separated by SEMICOLONS, e.g.
//   92,5;A / 50,0;B / 7,5;C        (what a decimal-comma spreadsheet writes)
// was split at the first comma: value 92 (so 92 %), treatment "5;A". POTH was then computed and shown
// from 0.92 / 0.50 / 0.07 under the names "5;A", "0;B", "5;C", with no note (the mean was 0.497, so
// even the off-centre warning stayed silent). The CSV import already refuses this form; the textarea
// now refuses it by line too, as it does the tab form (b4-poth-decimal-comma.test.mjs).
// The page's own scripts run in document order in a vm context; nothing of the parser is re-implemented.
// Reference: tests/fixtures/b4-poth-semicolon-reference.json (Rscript tests/fixtures/b4-poth-semicolon-reference.R).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const REF = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/b4-poth-semicolon-reference.json'), 'utf8'));
const refCase = (id) => REF.cases.find((c) => c.id === id);

function compute(text) {
  const elements = {};
  const document = { getElementById(id) { return elements[id] ||= { value: '', innerHTML: '', textContent: '', disabled: false, addEventListener() {}, setAttribute() {}, removeAttribute() {} }; } };
  const context = vm.createContext({ document, console, window: {}, TextEncoder, crypto: crypto.webcrypto });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'shared/poth.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'poth/transfer.js'), 'utf8'), context);
  const html = fs.readFileSync(path.join(ROOT, 'poth/index.html'), 'utf8');
  for (const script of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(script[1], context);
  elements.data.value = text;
  context.run();
  return { parsed: context.parse(text), state: context.exportState, out: elements.out.innerHTML };
}

for (const id of ['pct3', 'pct4', 'frac6']) {
  const c = refCase(id);
  test(`${id}: a semicolon-separated decimal-comma list is refused by line, nothing computed`, () => {
    const r = compute(c.text);
    assert.equal(r.state, null, `no POTH may be computed (page computed ${r.state && r.state.results.poth}; R misread value ${c.poth_misread}, intended ${c.poth})`);
    assert.equal(r.parsed.errs.length, c.n, 'every line must be named');
    c.labels.forEach((_, i) => assert.ok(r.parsed.errs.includes('line ' + (i + 1)), 'line ' + (i + 1)));
    assert.match(r.parsed.why.join('; '), /decimal comma/i);
    assert.match(r.out, /^<p class='hint'>Not computed: /);
    assert.doesNotMatch(r.out, /class='big/);
  });
  test(`${id} control: the same values with decimal points and commas match base R within 1e-9`, () => {
    const text = c.intended.map((v, i) => v + ', ' + c.labels[i]).join('\n');
    const r = compute(text);
    assert.equal(r.parsed.errs.length, 0, r.out);
    assert.ok(r.state, 'POTH must be computed');
    assert.equal(r.state.results.n, c.n);
    assert.ok(Math.abs(r.state.results.poth - c.poth) < 1e-9, `page ${r.state.results.poth} vs R ${c.poth}`);
    assert.match(r.out, new RegExp("<div class='big [a-z]+'>" + c.display.replace('.', '\\.') + '</div>'));
    assert.deepEqual([...r.parsed.rows.map((x) => x.label)], c.labels);
  });
}
test('one semicolon decimal-comma line among comma-separated decimal-point lines is refused by its own number', () => {
  const r = compute('0.92, A\n0,74;B\n0.55, C');
  assert.equal(r.parsed.errs.length, 1);
  assert.equal(r.parsed.errs[0], 'line 2');
  assert.match(r.parsed.why.join('; '), /line 2.*decimal comma/i);
  assert.equal(r.state, null);
});
test('unchanged: "1, 3" and "92,1" lists (value, comma, numbered treatment) are still read as before', () => {
  const a = compute('1, 3\n0, 1');
  assert.equal(a.parsed.errs.length, 0);
  assert.deepEqual([...a.parsed.rows.map((x) => x.v)], [1, 0]);
  const b = compute('92,1\n8,2');
  assert.equal(b.parsed.errs.length, 0);
  assert.deepEqual([...b.parsed.rows.map((x) => x.label)], ['1', '2']);
});
