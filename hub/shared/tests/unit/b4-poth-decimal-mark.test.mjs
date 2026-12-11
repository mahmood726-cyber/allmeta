// [B4] poth/: the "Decimal mark" control (Auto / Point / Comma). Supersedes PR #818.
// A line such as "0,92;Drug A" or "0,92 Drug A" has two readings the text alone cannot separate:
//   decimal comma -> score 0.92, treatment "Drug A"
//   decimal point -> score 0,    treatment "92;Drug A"   (the page splits at the first comma)
// Before this fix the page silently took the second: "0,92;Drug A ..." showed POTH 1.000 "High certainty"
// (intended 0.6286) and "0,92 Drug A ..." read every score as 0. PR #818 refused the semicolon form
// outright, which also refused valid decimal-point input ("100,5; active", "0,10; placebo"; review818.md).
// Now: Point = today's reading, nothing new refused. Comma = the decimal-comma reading. Auto (default) =
// today's reading for unambiguous lines; an ambiguous line computes nothing and shows both readings,
// naming the line, and asks the user to choose Point or Comma (one click then computes).
// The page's own scripts run in document order in a vm context; nothing of the parser is re-implemented.
// Reference: tests/fixtures/b4-poth-decimal-mark-reference.json (Rscript tests/fixtures/b4-poth-decimal-mark-reference.R).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const REF = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/b4-poth-decimal-mark-reference.json'), 'utf8'));
const refCase = (id) => {
  const c = REF.cases.find((x) => x.id === id);
  assert.ok(c, 'fixture case ' + id);
  return c;
};

// mode: undefined leaves the control untouched (the page default), else 'auto' | 'point' | 'comma'.
function compute(text, mode) {
  const elements = {};
  const document = { getElementById(id) { return elements[id] ||= { value: '', innerHTML: '', textContent: '', disabled: false, addEventListener() {}, setAttribute() {}, removeAttribute() {} }; } };
  const context = vm.createContext({ document, console, window: {}, TextEncoder, crypto: crypto.webcrypto });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'shared/poth.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'poth/transfer.js'), 'utf8'), context);
  const html = fs.readFileSync(path.join(ROOT, 'poth/index.html'), 'utf8');
  for (const script of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(script[1], context);
  if (mode !== undefined) elements['decimal-mark'] = { ...document.getElementById('decimal-mark'), value: mode };
  elements.data.value = text;
  context.run();
  return { parsed: context.parse(text), state: context.exportState, out: elements.out.innerHTML };
}
const close = (a, b) => Math.abs(a - b) < 1e-9;
const computed = (r) => r.state && r.state.results;
// R gives the closed form uncapped; the page caps the displayed POTH at 1 (shared/poth.js) and keeps s2/s2max.
const uncapped = (r) => r.state.results.s2 / r.state.results.s2max;

// ---- the bug: Auto (the default) must not silently pick a reading ----------------------------------
for (const id of ['frac6_semicolon', 'frac6_space', 'pct4_semicolon']) {
  const c = refCase(id);
  test(`${id}, Auto (default): nothing computed; the message names each line and gives both readings`, () => {
    const r = compute(c.text);
    assert.equal(r.state, null, `no POTH may be computed (page computed ${computed(r) && computed(r).poth}; R comma reading ${c.comma.poth})`);
    assert.doesNotMatch(r.out, /class='big/);
    assert.match(r.out, /Not computed/);
    assert.match(r.out, /ambiguous/i);
    assert.match(r.out, /Point/);
    assert.match(r.out, /Comma/);
    // line 1 is named, with the decimal-point and the decimal-comma reading of its score and name
    const first = c.text.split('\n')[0];
    assert.match(r.out, /line 1\b/);
    assert.ok(r.out.includes(String(c.point.raw[0])), 'point reading of line 1: ' + c.point.raw[0]);
    assert.ok(r.out.includes(String(c.comma.raw[0])), 'comma reading of line 1: ' + c.comma.raw[0]);
    assert.ok(r.out.includes(c.comma.labels[0]), 'comma-reading name');
    assert.ok(r.out.includes(c.point.labels[0]), 'point-reading name');
    assert.ok(first.length > 0);
    for (let i = 1; i <= c.n; i++) assert.match(r.out, new RegExp('line ' + i + '\\b'));
  });
}

// ---- Comma: the decimal-comma reading equals base R -------------------------------------------------
for (const id of ['frac6_semicolon', 'frac6_space', 'frac6_tab', 'pct4_semicolon', 'pct3_semicolon']) {
  const c = refCase(id);
  test(`${id}, Comma: scores and names are the decimal-comma reading; POTH matches base R within 1e-9`, () => {
    const r = compute(c.text, 'comma');
    assert.deepEqual([...r.parsed.errs], [], r.out);
    assert.ok(computed(r), 'POTH must be computed: ' + r.out);
    assert.equal(computed(r).n, c.n);
    assert.ok(close(uncapped(r), c.comma.poth), `page ${uncapped(r)} vs R ${c.comma.poth}`);
    r.parsed.rows.forEach((x, i) => assert.ok(close(x.v, c.comma.sucra[i]), `row ${i + 1}: ${x.v} vs ${c.comma.sucra[i]}`));
    assert.deepEqual([...r.parsed.rows.map((x) => x.label)], c.comma.labels);
    assert.match(r.out, new RegExp("<div class='big [a-z]+'>" + c.comma.display.replace('.', '\\.') + '</div>'));
  });
}

// ---- valid decimal-point input (review818.md BLOCKER) is never newly refused -----------------------
for (const id of ['numbered_semicolon', 'dose_space']) {
  const c = refCase(id);
  test(`${id}, Point: exactly the decimal-point reading (scores, names, POTH = base R)`, () => {
    const r = compute(c.text, 'point');
    assert.deepEqual([...r.parsed.errs], [], r.out);
    assert.ok(computed(r), 'POTH must be computed: ' + r.out);
    assert.ok(close(uncapped(r), c.point.poth), `page ${uncapped(r)} vs R ${c.point.poth}`);
    r.parsed.rows.forEach((x, i) => assert.ok(close(x.v, c.point.sucra[i]), `row ${i + 1}`));
    assert.deepEqual([...r.parsed.rows.map((x) => x.label)], c.point.labels);
    assert.match(r.out, new RegExp("<div class='big [a-z]+'>" + c.point.display.replace('.', '\\.') + '</div>'));
  });
  test(`${id}, Auto: no error is recorded; nothing is computed until Point or Comma is chosen, and the message gives both readings`, () => {
    const r = compute(c.text);
    assert.equal(r.state, null);
    assert.deepEqual([...r.parsed.errs], [], 'an ambiguous line is not an error');
    assert.match(r.out, /ambiguous/i);
    assert.match(r.out, /line 1\b/);
    assert.ok(r.out.includes(c.point.labels[0]) && r.out.includes(c.comma.labels[0]), r.out);
    assert.match(r.out, /Point/);
    assert.match(r.out, /Comma/);
  });
}
test('numbered_semicolon, Comma: 100.5 is out of range and that line is refused (the user chose the reading)', () => {
  const r = compute(refCase('numbered_semicolon').text, 'comma');
  assert.equal(r.state, null);
  assert.deepEqual([...r.parsed.errs], ['line 1']);
});
test('dose_space, Comma: the decimal-comma reading equals base R', () => {
  const c = refCase('dose_space');
  const r = compute(c.text, 'comma');
  assert.ok(computed(r), r.out);
  assert.ok(close(uncapped(r), c.comma.poth), `page ${uncapped(r)} vs R ${c.comma.poth}`);
  assert.deepEqual([...r.parsed.rows.map((x) => x.label)], c.comma.labels);
});

// ---- Point and Auto are today's page for every input that is not ambiguous --------------------------
const ORDINARY = [
  '0.92, Drug A\n0.74, Drug B\n0.55, Drug C\n0.41, Drug D\n0.23, Drug E\n0.15, Drug F',
  '0.92\tA\n0.74\tB\n0.55\tC',
  '92%, A\n50%, B\n8%, C',
  '1, 3\n0.2, 4',
  '92,1\n40,2\n10,3',
  '0,92\n0,74\n0,55',
  '0,92\tA\n0,74\tB\n0,55\tC',
  '0.7\n0.5\n0.3',
];
for (const text of ORDINARY) {
  test(`unchanged in Point and in Auto: ${JSON.stringify(text).slice(0, 40)}`, () => {
    const base = compute(text, 'point');
    for (const mode of [undefined, 'auto']) {
      const r = compute(text, mode);
      assert.deepEqual([...r.parsed.errs], [...base.parsed.errs]);
      assert.equal(JSON.stringify(r.parsed.rows.map((x) => [x.v, x.label, x.tok])), JSON.stringify(base.parsed.rows.map((x) => [x.v, x.label, x.tok])));
      assert.equal(computed(r) ? computed(r).poth : null, computed(base) ? computed(base).poth : null);
    }
  });
}
test('Comma accepts decimal points too, and "1, 3" keeps its numbered treatment', () => {
  const a = compute('0.92, A\n0,74; B\n0.55 C', 'comma');
  assert.equal(JSON.stringify(a.parsed.rows.map((x) => [x.v, x.label])), JSON.stringify([[0.92, 'A'], [0.74, 'B'], [0.55, 'C']]));
  const b = compute('1, 3\n0.2, 4', 'comma');
  assert.equal(JSON.stringify(b.parsed.rows.map((x) => [x.v, x.label])), JSON.stringify([[1, '3'], [0.2, '4']]));
});
test('Auto with an ambiguous line: the list-wide "92,1" judgement waits for the choice (agy review of #825)', () => {
  // Before: the bare lines 2-3 alone were judged "every line reads as the same value 0" beside the prompt.
  const r = compute('0,92; Drug A\n0,74\n0,55');
  assert.equal(r.state, null);
  assert.match(r.out, /ambiguous/i);
  assert.doesNotMatch(r.out, /Also check/);
  assert.deepEqual([...r.parsed.errs], []);
  // Point: today's reading (the bare lines read as 0 with numbered names; nothing refused beyond today)
  const p = compute('0,92; Drug A\n0,74\n0,55', 'point');
  assert.equal(JSON.stringify(p.parsed.rows.map((x) => [x.v, x.label])), JSON.stringify([[0, '92; Drug A'], [0, '74'], [0, '55']]));
  const c = compute('0,92; Drug A\n0,74\n0,55', 'comma');
  assert.equal(JSON.stringify(c.parsed.rows.map((x) => [x.v, x.label])), JSON.stringify([[0.92, 'Drug A'], [0.74, 'T2'], [0.55, 'T3']]));
});
