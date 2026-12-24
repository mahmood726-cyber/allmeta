// workbench: a pasted line is either read exactly or named in the Notes; no number is taken from a field that is
// not a number, and no line disappears without a word.
// Found while running the bug classes of the audit of R package meta through the page (values read from the wrong
// place, studies silently not analysed: register rows 21, 41, 62, 70-72, 106). Before the fix (main fcd0b4e):
//   "A; 0,5; 0,1"      -> effect 5, SE 1          (decimal commas, semicolons)
//   "A<TAB>0,5<TAB>0,1" -> effect 0, SE 1
//   "A, 0.3, 0.2x"     -> SE 0.2;  "A,0x10,0.1" -> effect 0   (parseFloat reads the leading digits)
//   "A,0.3,0.2,extra" as one of the first three lines, "A,Infinity,1", "A, 0.3, 0.2," -> line dropped, no note
// Reference for the pooled value of the three clean studies: metafor 4.8-0 (webR, R 4.5.1)
//   rma(yi = c(.3,.5,.1), sei = c(.2,.1,.15), method = "PM", control = list(tol = 1e-12)) -> 0.323775077 [0.083555382, 0.563994772]
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

// the page's own parser: its test hook, or (before the hook existed) the function text of the page
const parse = (p) => p.ctx.__almWorkbenchParse || new Function(p.html.match(/function parseStudies\(text\) \{[\s\S]*?\n    \}\n/)[0] + ';return parseStudies;')();
function load(data) {
  const p = loadPage('workbench/index.html', {
    shared: ['shared/ma-core.js', 'shared/heterogeneity-ci.js'],
    pick: s => s.includes('"workbench-v1"'),
    storage: { 'workbench-v1': JSON.stringify({ data, title: 't' }) },
  });
  return { head: text(p.el('headline').innerHTML), notes: text(p.el('warn-banner').innerHTML), parsed: JSON.parse(JSON.stringify(parse(p)(data))) };
}
const CLEAN = 'A, 0.3, 0.2\nB, 0.5, 0.1\nC, 0.1, 0.15';
const est = (r) => r.parsed.studies.map(s => [s.label, s.est, s.se]);

test('clean lines: unchanged reading and pooled value (metafor PM)', () => {
  const r = load(CLEAN);
  assert.deepEqual(est(r), [['A', 0.3, 0.2], ['B', 0.5, 0.1], ['C', 0.1, 0.15]]);
  assert.equal(r.notes, '');
  assert.match(r.head, /k 3 /); assert.match(r.head, /0\.324 \[0\.084, 0\.564\]/, r.head);
  // header line, comment, blank line, label with a comma, tab-separated, exponent, leading dot, trailing delimiter
  assert.deepEqual(est(load('study, est, se\n# note\n\nSmith, 2020, 0.3, 0.2\nB\t.5\t1e-1\nC, 0.1, 0.15,')),
    [['Smith, 2020', 0.3, 0.2], ['B', 0.5, 0.1], ['C', 0.1, 0.15]]);
  assert.equal(load('study, est, se\n' + CLEAN).notes, '');
});

test('decimal commas with semicolons or tabs are not read as other numbers', () => {
  for (const data of ['A; 0,5; 0,1\nB; 0,3; 0,2\nC; 0,1; 0,15', 'A\t0,5\t0,1\nB\t0,3\t0,2\nC\t0,1\t0,15']) {
    const r = load(data);
    assert.deepEqual(est(r), [], 'numbers were read from ' + JSON.stringify(data));
    assert.match(r.notes, /Line 1: .*decimal comma/i); assert.match(r.notes, /Line 3/);
    assert.doesNotMatch(r.head, /k 3/);
  }
});

test('a field that only starts like a number is not a number', () => {
  for (const [bad, what] of [['A, 0.3, 0.2x', '0.2x'], ['A, 0x10, 0.1', '0x10'], ['A, 0.5e, 0.1', '0.5e'], ['A, 1,5e, 0.1', '5e'], ['A, 0.3, 0.2 (SE)', '0.2 (SE)'], ['A, Infinity, 1', 'Infinity'], ['A, 0.3, NaN', 'NaN']]) {
    const r = load(bad + '\nB, 0.5, 0.1\nC, 0.1, 0.15');
    assert.deepEqual(est(r), [['B', 0.5, 0.1], ['C', 0.1, 0.15]], bad);
    assert.ok(r.notes.includes('Line 1') && r.notes.includes(what), bad + ' -> ' + r.notes);
    assert.match(r.head, /k 2 /);
  }
});

test('no line is dropped without a note, wherever it stands', () => {
  for (const [data, line] of [['A, 0.3, 0.2, extra\nB, 0.5, 0.1\nC, 0.1, 0.15', 1], ['A, 0.3, 0.2\nB, 0.5, abc\nC, 0.1, 0.15', 2],
    ['study, est, se\nA, 0.3, typo\nB, 0.5, 0.1\nC, 0.1, 0.15', 2], ['A, 0.3, 0.2\nB, 0.5, 0\nC, 0.1, -0.15', 2], ['A, 0.3\nB, 0.5, 0.1\nC, 0.1, 0.15', 1]]) {
    const r = load(data);
    assert.ok(r.notes.includes('Line ' + line), JSON.stringify(data) + ' -> notes: ' + r.notes);
    assert.ok(r.parsed.studies.length + r.parsed.warnings.length >= 3, 'a line vanished: ' + JSON.stringify(data));
  }
  // a heading and a title line before the data stay silent
  assert.equal(load('My review\nstudy, effect, SE\n' + CLEAN).notes, '');
});

test('five or more all-integer fields: read as before, with a note that decimal commas would look the same', () => {
  const r = load('A,0,3,0,2\nB,0,5,0,1');
  assert.deepEqual(est(r), [['A, 0, 3', 0, 2], ['B, 0, 5', 0, 1]]);
  assert.match(r.notes, /Line 1: .*decimal comma/i);
  assert.equal(load('Smith, 2020, 0.3, 0.2\nJones, 2021, 0.5, 0.1').notes, '');
});
