// [B1] B7 (KNOWN_BUGS): malformed proportion rows must refuse the whole analysis,
// never be dropped or misread, and a refusal must clear the previous result.
// Requirement tests for the #293/#315 defects on the current parser (which
// throws on the first invalid row since #314).
import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from './p09-proportion-harness.mjs';

const valid = '12,150,A\n8,90,B\n20,200,C';
const bad = [
  ['negative events', '-1,100,Neg'],
  ['events above total', '101,100,Over'],
  ['missing events', ',100,Missing'],
  ['missing total', '12,,NoTotal'],
  ['total only', '12'],
  ['trailing junk on a count', '12abc,150,Junk'],
  ['fractional count', '1.5,100,Frac'],
  ['zero total', '0,0,Zero'],
  ['exponent notation', '1e1,100,Exp'],
];

for (const [name, row] of bad) {
  test(`B7 plant: ${name} refuses the whole analysis and clears the previous result`, () => {
    const h = harness();
    assert.equal(h.run(valid).k, 3, 'control fit succeeds first');
    assert.notEqual(h.get('forest').innerHTML, '');
    const result = h.run(valid + '\n' + row);
    assert.equal(result, null, 'no fit of the surviving rows may be reported');
    assert.equal(h.details(), null, 'no validation snapshot for a refused run');
    assert.equal(h.get('analysis-status').hidden, true, 'refusal must not announce success');
    assert.match(h.get('res-body').innerHTML, /Row 4/, 'refusal names the offending row');
    assert.equal(h.get('forest').innerHTML, '', 'previous forest cleared');
    assert.equal(h.get('het').innerHTML, '', 'previous heterogeneity cleared');
    assert.equal(h.context.__propMaBusStudies().length, 0, 'no shortened dataset reaches the bus');
    assert.throws(() => h.context.__almPropValidation.parse(valid + '\n' + row));
    assert.equal(h.run(valid).k, 3, 'correcting the input recovers');
    assert.equal(h.get('analysis-status').hidden, false);
  });
}

test('B7 control: blank lines are not rows and do not refuse', () => {
  const h = harness();
  assert.equal(h.run('12,150,A\n\n8,90,B\n   \n20,200,C\n').k, 3);
});

// Codex second opinion on #755 @79135087: a quoted empty record ("") is a record with no counts, not a blank line.
// It was dropped (k = 2 fit and bus export) at the end of the input, with or without a final newline, and in the
// middle; the extras parser dropped it too. Physical blank lines are still skipped by the page.
for (const [name, text, row] of [
  ['at the end, no final newline', '10,100,A\n20,100,B\n""', 3],
  ['at the end, with a final newline', '10,100,A\n20,100,B\n""\n', 3],
  ['in the middle', '10,100,A\n""\n20,100,B', 2],
]) {
  test(`Codex #755: a quoted empty record ${name} refuses the analysis`, () => {
    const h = harness();
    assert.equal(h.run(valid).k, 3);
    assert.equal(h.run(text), null, 'no fit of the remaining rows');
    assert.match(h.get('res-body').innerHTML, new RegExp('Row ' + row));
    assert.equal(h.context.__propMaBusStudies().length, 0);
    assert.throws(() => h.context.__almPropValidation.parse(text));
  });
}
test('Codex #755: physical blank lines are still skipped by the page', () => {
  assert.equal(harness().run('10,100,A\n\n20,100,B\n\n').k, 2);
});
test('Codex #755: the extras parser refuses a quoted empty record too', async () => {
  const { readFileSync } = await import('node:fs');
  const vm = await import('node:vm');
  const ctx = vm.createContext({});
  vm.runInContext(readFileSync(new URL('../../../../proportion-ma/plus-core.js', import.meta.url), 'utf8'), ctx);
  for (const text of ['10,100,A\n20,100,B\n""', '10,100,A\n20,100,B\n""\n', '10,100,A\n""\n20,100,B'])
    assert.throws(() => ctx.AlmPropPlusCore.parse(text), /row/i, JSON.stringify(text));
  assert.equal(ctx.AlmPropPlusCore.parse('10,100,A\n20,100,B').length, 2);
});

// Round 2 (Codex second opinion on 78df6c2b): the CSV readers deleted every unquoted CR, so '1\r0' became the
// count 10. Main kept the CR in the token and refused the row; only CRLF is a line ending.
test('Round 2: a CR inside a count refuses the row (page and extras); CRLF input still fits', async () => {
  const h = harness();
  assert.equal(h.run('1\r0,100,A\n20,100,B\n30,100,C'), null, 'no fit of 1\\r0 as 10');
  assert.equal(h.context.__propMaBusStudies().length, 0);
  assert.equal(h.run('10,100,A\r\n20,100,B\r\n30,100,C\r\n').k, 3);
  const { readFileSync } = await import('node:fs');
  const vm = await import('node:vm');
  const ctx = vm.createContext({});
  vm.runInContext(readFileSync(new URL('../../../../proportion-ma/plus-core.js', import.meta.url), 'utf8'), ctx);
  assert.throws(() => ctx.AlmPropPlusCore.parse('1\r0,100,A\n20,100,B'));
  assert.equal(ctx.AlmPropPlusCore.parse('10,100,A\r\n20,100,B\r\n').length, 2);
});

// API second opinion on #755 @c269d552: a total written with a thousands separator ("5, 12,500, Smith 2010")
// splits into extra fields and is read as 5/12 labelled "500", with no message. Parser rule: keep main's
// reading of the row and warn, naming it; a well-formed three-field row gets no note.
test('API review #755: a row with more than three fields is read as on main and named in a warning', () => {
  const h = harness();
  const r = h.run('12,150,A\n5, 12,500, Smith 2010\n20,200,C');
  assert.equal(r.k, 3, 'main reads the row; it is not refused');
  assert.equal(h.get('k-warn').style.display, 'block', 'a warning is shown');
  assert.match(h.get('k-warn').textContent, /Row 2/);
  assert.match(h.get('k-warn').textContent, /events = 5, total = 12/);
  assert.match(h.get('k-warn').textContent, /thousands separator/);
  h.run(valid);
  assert.equal(h.get('k-warn').style.display, 'none', 'no note for three-field rows');
  h.run('12,150,A\n5, 12,500, Smith 2010\n20,200,C', 'logit', 'DL');
  assert.match(h.get('k-warn').textContent, /Row 2/, 'the note survives the DL k<10 message');
  assert.match(h.get('k-warn').textContent, /DerSimonian-Laird/);
});
