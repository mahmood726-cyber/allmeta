// [B4] KNOWN_BUGS B14: on poth/, a labelled decimal-comma list such as
//   0,92<TAB>A / 0,74<TAB>B / 0,55<TAB>C
// must never be silently read as other numbers. The page refuses such lines by number and
// computes nothing (the same choice as the CSV import, which refuses decimal commas).
// The page's own scripts are run in document order in a vm context, as poth/tests/parity-batch.cjs
// does; nothing of the parser is re-implemented here. Dot-decimal controls are compared with the
// base-R closed form in tests/fixtures/b4-poth-reference.json (Rscript tests/fixtures/b4-poth-reference.R).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const REF = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/b4-poth-reference.json'), 'utf8'));
const refCase = (id) => REF.cases.find((c) => c.id === id);

function page() {
  const elements = {};
  const document = { getElementById(id) { return elements[id] ||= { value: '', innerHTML: '', textContent: '', disabled: false, addEventListener() {}, setAttribute() {}, removeAttribute() {} }; } };
  const context = vm.createContext({ document, console, window: {}, TextEncoder, crypto: crypto.webcrypto });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'shared/poth.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'poth/transfer.js'), 'utf8'), context);
  const html = fs.readFileSync(path.join(ROOT, 'poth/index.html'), 'utf8');
  for (const script of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(script[1], context);
  return { context, elements };
}
function compute(text) {
  const { context, elements } = page();
  elements.data.value = text;
  context.run();
  return { parsed: context.parse(text), state: context.exportState, out: elements.out.innerHTML };
}
const tabList = (c, fmt) => c.sucra.map((v, i) => fmt(v) + '\t' + c.labels[i]).join('\n');
const comma = (v) => String(v).replace('.', ',');

for (const id of ['three', 'five']) {
  const c = refCase(id);
  test(`B14 ${id}: labelled decimal-comma list is refused by line, nothing computed`, () => {
    const text = tabList(c, comma);
    const r = compute(text);
    const lines = c.sucra.map((_, i) => 'line ' + (i + 1));
    assert.deepEqual([...r.parsed.errs], lines, 'every decimal-comma line must be named');
    assert.match(r.parsed.why.join('; '), /decimal comma/i);
    assert.equal(r.state, null, 'no POTH may be computed or exported');
    assert.match(r.out, /^<p class='hint'>Not computed: /);
    assert.doesNotMatch(r.out, /class='big/);
    assert.match(r.out, /0,92/);
    assert.match(r.out, /0\.92/);
  });
  test(`B14 ${id} control: the same list with decimal points matches base R within 1e-9`, () => {
    const r = compute(tabList(c, String));
    assert.deepEqual([...r.parsed.errs], []);
    assert.ok(r.state, 'POTH must be computed');
    assert.equal(r.state.results.n, c.n);
    assert.ok(Math.abs(r.state.results.poth - c.poth) < 1e-9, `page ${r.state.results.poth} vs R ${c.poth}`);
    assert.match(r.out, new RegExp("<div class='big [a-z]+'>" + c.display.replace('.', '\\.') + '</div>'));
    assert.deepEqual([...r.parsed.rows.map((x) => x.label)], c.labels);
  });
}
test('B14: one decimal-comma line among decimal-point lines is refused by its own line number', () => {
  const r = compute('0.92\tA\n0,74\tB\n0.55\tC');
  assert.deepEqual([...r.parsed.errs], ['line 2']);
  assert.match(r.parsed.why.join('; '), /line 2.*decimal comma/i);
  assert.equal(r.state, null);
});
test('B14: a percentage written with a decimal comma before a tab is refused too', () => {
  // On unmodified main this is read as 92%, 74%, 55% with names "5%<TAB>A" etc.
  const r = compute('92,5%\tA\n74,1%\tB\n55,0%\tC');
  assert.deepEqual([...r.parsed.errs], ['line 1', 'line 2', 'line 3']);
  assert.match(r.parsed.why.join('; '), /decimal comma/i);
  assert.equal(r.state, null);
});
test('B14 regression: the misreading the bug produced (three zeros, POTH capped at 1) does not occur', () => {
  const zeros = refCase('misread_as_zeros');
  assert.equal(zeros.poth, 1.5);
  const r = compute(tabList(refCase('three'), comma));
  assert.ok(!r.parsed.rows.some((x) => x.v === 0 && /\t/.test(x.label)), 'no row may be read as 0 with a tab inside its name');
  assert.doesNotMatch(r.out, /capped at 1/);
});
test('B14 control: earlier decimal-comma rules are unchanged (numbered treatments, all-same-value refusal)', () => {
  assert.deepEqual([...compute('1, 3\n0.2, 4').parsed.errs], []);
  const numbered = compute('92,1\n40,2\n10,3');
  assert.deepEqual([...numbered.parsed.errs], []);
  assert.match(numbered.parsed.warn.join(' '), /numbered treatment/);
  assert.deepEqual([...compute('0,92\n0,74\n0,55').parsed.errs], ['line 1', 'line 2', 'line 3']);
});
