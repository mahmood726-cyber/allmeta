import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../../../mh-peto/index.html', import.meta.url), 'utf8');
const start = html.indexOf('    var Z975 =');
const end = html.indexOf('    function drawLabbe(', start);
assert.ok(start >= 0 && end > start, 'the production parser, engine and run function are present');
const code = html.slice(start, end);

// Execute the actual parser and run path without a browser. Only drawing and
// the shared lifecycle wrapper are stubbed; parsing, pooling and errors are real.
function app() {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      value: '', innerHTML: '', textContent: '', hidden: true, disabled: false,
      attributes: {},
      setAttribute(name, value) { this.attributes[name] = value; },
      removeAttribute(name) { delete this.attributes[name]; },
    });
    return elements.get(id);
  };
  const ctx = vm.createContext({
    document: { getElementById: element },
    window: { alm: { analysisLifecycle: fn => fn } },
    drawForest() {}, drawLabbe() {},
  });
  vm.runInContext(code, ctx, { filename: 'mh-peto/index.html' });
  element('measure').value = 'OR';
  return { ctx, element, run(text) { element('src').value = text; ctx.run(); } };
}

const valid = 'A,1,10,2,10\nB,2,20,3,20\nC,3,30,4,30';
const plain = value => JSON.parse(JSON.stringify(value));
const expected = [
  { label: 'A', e1: 1, n1: 10, e2: 2, n2: 10 },
  { label: 'B', e1: 2, n1: 20, e2: 3, n2: 20 },
  { label: 'C', e1: 3, n1: 30, e2: 4, n2: 30 },
];

test('plant P10-R6: a first study with blank counts blocks pooling and clears prior results', () => {
  const a = app();
  a.run(valid);
  assert.equal(a.ctx._lastResults.k, 3, 'control input creates results before the invalid rerun');
  const input = 'MissingTrial,,,,\n' + valid;
  a.run(input);
  assert.equal(a.ctx._lastResults, null, 'an incomplete first study must prevent partial pooling');
  assert.equal(a.element('pooled-body').innerHTML, '');
  assert.equal(a.element('per-body').innerHTML, '');
  assert.equal(a.element('k-note').textContent, '');
  assert.equal(a.element('input-errors').hidden, false);
  assert.match(a.element('input-errors').innerHTML, /No analysis was run/);
  assert.match(a.element('input-errors').innerHTML, /Line 1 \(MissingTrial\)/);
  for (const field of ['e1', 'n1', 'e2', 'n2']) {
    assert.ok(a.element('input-errors').innerHTML.includes(field + ' is empty'));
  }
  assert.equal(a.element('src').attributes['aria-invalid'], 'true');
  assert.deepEqual(plain(a.ctx.parse(input)), []);
  assert.deepEqual(plain(a.ctx.parseInput(input).notes), []);
});

for (const [name, first, message] of [
  ['blank counts under a header-like study label', 'study,,,,', /e1 is empty/],
  ['all nonnumeric counts', 'MissingTrial,NA,NA,NA,NA', /e1 = "NA" is not a whole number/],
  ['empty study label and counts', ',,,,', /e1 is empty/],
  ['too few blank fields', 'MissingTrial,,,', /expected 5 values .* found 4/],
  ['too many blank fields', 'MissingTrial,,,,,', /expected 5 values .* found 6/],
  ['unknown textual header', 'trial,events,total,events,total', /e1 = "events" is not a whole number/],
  ['misordered header', 'study,n1,e1,e2,n2', /e1 = "n1" is not a whole number/],
  ['header with extra column', 'study,e1,n1,e2,n2,extra', /expected 5 values .* found 6/],
]) {
  test('plant P10-R6: first row with ' + name + ' is validated', () => {
    const a = app(), input = first + '\n' + valid;
    const parsed = a.ctx.parseInput(input);
    assert.equal(parsed.errors.length, 1, 'unrecognized first rows must not be discarded as headers');
    assert.equal(parsed.errors[0].line, 1);
    assert.match(parsed.errors[0].message, message);
    assert.deepEqual(plain(parsed.notes), []);
    assert.deepEqual(plain(a.ctx.parse(input)), []);
  });
}

test('control: explicit headers preserve all valid studies across supported delimiters', () => {
  const a = app();
  for (const delimiter of [',', '\t', ';']) {
    for (const [header, rows] of [
      ['study,e1,n1,e2,n2', valid],
      ['e1,n1,e2,n2,label', '1,10,2,10,A\n2,20,3,20,B\n3,30,4,30,C'],
      ['e1,n1,e2,n2,study', '1,10,2,10,A\n2,20,3,20,B\n3,30,4,30,C'],
      ['e1,n1,e2,n2', '1,10,2,10\n2,20,3,20\n3,30,4,30'],
    ]) {
      const normalizedHeader = header.split(',').map(field => ' "' + field.toUpperCase() + '" ').join(delimiter);
      const input = '\r\n' + normalizedHeader + '\r\n' + rows.replaceAll(',', delimiter);
      const parsed = a.ctx.parseInput(input);
      assert.deepEqual(plain(parsed.errors), [], input);
      assert.deepEqual(plain(parsed.notes), ['Line 2 looks like a header row and was ignored.']);
      const labels = header === 'e1,n1,e2,n2' ? expected.map((r, i) => ({ ...r, label: 'Study ' + (i + 1) })) : expected;
      assert.deepEqual(plain(a.ctx.parse(input)), labels);
      a.run(input);
      assert.equal(a.ctx._lastResults.k, 3);
      assert.equal(a.element('input-errors').hidden, true);
    }
  }
});

test('control: headerless label-first and legacy numeric-first data preserve every row', () => {
  const a = app();
  for (const input of [valid, '1,10,2,10,A\n2,20,3,20,B\n3,30,4,30,C']) {
    assert.deepEqual(plain(a.ctx.parse(input)), expected);
    assert.deepEqual(plain(a.ctx.parseInput(input).notes), []);
    a.run(input);
    assert.equal(a.ctx._lastResults.k, 3);
  }
  assert.deepEqual(plain(a.ctx.parse('"Smith, 2001",1,10,2,10\nB,2,20,3,20')), [
    { ...expected[0], label: 'Smith, 2001' }, expected[1],
  ]);
});

test('control: later blank studies and repeated headers still block the whole analysis', () => {
  const a = app();
  for (const [input, line] of [
    [valid + '\nMissingTrial,,,,', 4],
    ['study,e1,n1,e2,n2\nMissingTrial,,,,\n' + valid, 2],
    ['study,e1,n1,e2,n2\nstudy,e1,n1,e2,n2\n' + valid, 2],
  ]) {
    const parsed = a.ctx.parseInput(input);
    assert.equal(parsed.errors.length, 1);
    assert.equal(parsed.errors[0].line, line);
    assert.deepEqual(plain(a.ctx.parse(input)), []);
    a.run(input);
    assert.equal(a.ctx._lastResults, null);
    assert.equal(a.element('input-errors').hidden, false);
  }
});

test('control: repairing a blank first study restores all four studies and clears errors', () => {
  const a = app();
  a.run('study,e1,n1,e2,n2\nMissingTrial,,,,\n' + valid);
  assert.equal(a.element('input-errors').hidden, false);
  a.run('MissingTrial,1,10,2,10\n' + valid);
  assert.equal(a.ctx._lastResults.k, 4);
  assert.equal(a.element('input-errors').hidden, true);
  assert.equal(a.element('src').attributes['aria-invalid'], undefined);
  assert.match(a.element('per-body').innerHTML, /MissingTrial/);
});

// Codex/agy review of #766 (9 Dec 2026): under an explicit four-count header the
// counts come first, so a quoted first count followed by an empty label is data,
// not a label-first row with a missing n2.
test('plant B8 review: quoted first count with an empty label is kept under an e1,n1,e2,n2 header', () => {
  const a = app();
  const input = 'e1,n1,e2,n2\n"1",10,2,10,\n"2",20,3,20,\n3,30,4,30';
  const parsed = a.ctx.parseInput(input);
  assert.deepEqual(plain(parsed.errors), []);
  assert.deepEqual(plain(a.ctx.parse(input)), expected.map((r, i) => ({ ...r, label: 'Study ' + (i + 1) })));
  // Without a header the documented headerless rule still refuses the shifted row.
  assert.equal(a.ctx.parseInput('"1",10,2,10,\nB,2,20,3,20').errors.length, 1);
  // Under the same header, a label-first row still reads as label + counts.
  assert.deepEqual(plain(a.ctx.parse('e1,n1,e2,n2\nA,1,10,2,10\nB,2,20,3,20')), expected.slice(0, 2));
});

// Codex/agy review round 2 of #766 (9 Dec 2026).
// Ruling of 13 Dec 2026 (parser rule: keep main's reading and warn, naming the row). An earlier round read an
// all-numeric 5-field row under e1,n1,e2,n2 counts-first with the fifth number as the label; that changed rows main
// pooled ("1,10,20,100,200": main 10/20 v 100/200) and refused others ("1,12,500,20,500": e2 500 > n2 20). Main reads
// the first number as the study label. That reading is kept, and each such line is named.
test('a five-number row under e1,n1,e2,n2 keeps main\'s reading (first number the label), and its line is named', () => {
  const a = app();
  const input = 'e1,n1,e2,n2\n1,12,500,20,500\n2,15,400,25,400\n3,30,40,100,Trial C\n4,40,50,100';
  const p = a.ctx.parseInput(input);
  assert.deepEqual(plain(p.errors), [], 'nothing main read is refused');
  assert.deepEqual(plain(a.ctx.parse(input)), [
    { label: '1', e1: 12, n1: 500, e2: 20, n2: 500 },
    { label: '2', e1: 15, n1: 400, e2: 25, n2: 400 },
    { label: 'Trial C', e1: 3, n1: 30, e2: 40, n2: 100 },
    { label: 'Study 4', e1: 4, n1: 40, e2: 50, n2: 100 },
  ]);
  const notes = plain(p.notes);
  for (const [line, first] of [[2, '1'], [3, '2']]) {
    const named = notes.filter(n => n.startsWith('Line ' + line + ':'));
    assert.equal(named.length, 1, 'line ' + line + ' is named once: ' + JSON.stringify(notes));
    assert.match(named[0], new RegExp('five numbers under an e1,n1,e2,n2 header.*"' + first + '" is read as the study label.*as before'));
  }
  assert.equal(notes.filter(n => /^Line [45]:/.test(n)).length, 0, 'a text label and a 4-field row are not named');
  // The row the earlier round read counts-first: main's reading again (MH inputs 10/20 v 100/200).
  assert.deepEqual(plain(a.ctx.parse('e1,n1,e2,n2\n1,10,20,100,200\n2,20,30,100,300')), [
    { label: '1', e1: 10, n1: 20, e2: 100, n2: 200 },
    { label: '2', e1: 20, n1: 30, e2: 100, n2: 300 },
  ]);
  // Without a header nothing is named: the reading was never in question.
  assert.deepEqual(plain(a.ctx.parseInput('1,12,500,20,500\n2,15,400,25,400').notes), []);
});
test('Codex #766: without a header a quoted first field is the label, so a bad n2 is refused, not shifted', () => {
  const a = app();
  // Round 2: 1e3 and 0x10 are numbers to JS (base refused them as n2); isTextLabel took them as labels.
  for (const bad of ['"1",10,20,100,NA', '"1",10,20,100,"1,000"', '"1",10,20,100,1e3', '1,10,20,100,1e3', '"1",10,20,100,0x10', '"1",10,20,100,0x100',
    // Codex second opinion on 63413680: a label needs a letter and is not an error code or Infinity.
    '"1",10,20,100,#N/A', '1,10,20,100,#N/A', '"1",10,20,100,Infinity', '1,10,20,100,-Inf', '1,10,20,100,?']) {
    const p = a.ctx.parseInput(bad + '\nB,2,50,3,50');
    assert.equal(p.errors.length, 1, bad);
    assert.match(p.errors[0].message, /n2/, bad);
    assert.deepEqual(plain(a.ctx.parse(bad + '\nB,2,50,3,50')), [], 'nothing is pooled: ' + bad);
  }
  // a quoted numeric label with valid counts is still read label-first
  assert.deepEqual(plain(a.ctx.parse('"1",10,20,30,100\nB,2,50,3,50'))[0], { label: '1', e1: 10, n1: 20, e2: 30, n2: 100 });
});
test('plant B8 review 2: a study header refuses a 4-field row instead of shifting its counts', () => {
  const a = app();
  for (const input of ['study,e1,n1,e2,n2\n1,10,2,10\nB,2,20,3,20', 'study,e1,n1,e2,n2\nA,1,10,2,10\n7,1,10,2']) {
    const parsed = a.ctx.parseInput(input);
    assert.equal(parsed.errors.length, 1, input);
    assert.match(parsed.errors[0].message, /expected 5 values .* found 4/);
    assert.deepEqual(plain(a.ctx.parse(input)), []);
  }
});

// Codex/agy review round 3 of #766: what the loader writes parses label-first, and a missing count is refused.
test('B8 review 3: loader text with a numeric quoted label and an empty n2 is refused, not shifted', () => {
  const a = app();
  assert.deepEqual(plain(a.ctx.parse('study,e1,n1,e2,n2\n"7",1,10,2,20\n"Smith, J",2,20,3,20')), [
    { label: '7', e1: 1, n1: 10, e2: 2, n2: 20 }, { label: 'Smith, J', e1: 2, n1: 20, e2: 3, n2: 20 },
  ]);
  const parsed = a.ctx.parseInput('study,e1,n1,e2,n2\n"7",1,10,2,\n"B",2,20,3,20');
  assert.equal(parsed.errors.length, 1);
  assert.match(parsed.errors[0].message, /n2 is empty/);
});
