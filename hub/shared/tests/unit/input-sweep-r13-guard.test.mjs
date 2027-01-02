// shared/input-guard.js: "Std err (log)" / "Standard error (log scale)" are SE headings like "SE (log)" already was.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
globalThis.window = globalThis;
const require = createRequire(import.meta.url);
require('../../../../shared/input-guard.js');
const G = globalThis.AlmInputGuard;
test('an SE heading with a unit in brackets is read as an SE, whatever the spelling', () => {
  for (const h of ['SE (log)', 'Std err (log)', 'Std. Error (log scale)', 'Standard error (log HR)', 'sei (ln)'])
    assert.equal(G.roleOf(h), 'se', h);
});
test('the swapped-column guard now fires for "Std err (log)" before the estimate', () => {
  const r = G.check('study,Std err (log),estimate\nA,0.1,0.8\nB,0.2,0.6');
  assert.ok(r.problems.length > 0 && /before the estimate/.test(r.problems.join(' ')), JSON.stringify(r.problems));
});
test('correct order with the same headings passes; a study column named like an SE word is not read as one', () => {
  assert.equal(G.check('study,estimate,Std err (log)\nA,0.8,0.1\nB,0.6,0.2').problems.length, 0);
  assert.equal(G.roleOf('Study'), null);
});

// hub/shared/csv-upload.js: the same heading spelt twice (case, spacing, punctuation) is named when one of them is dropped.
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const ctx = { console, document: {}, FileReader: function () {} }; ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('../../csv-upload.js', import.meta.url), 'utf8'), ctx);
const parse = ctx.alm.csvUpload.parse;
const cols = [{ name: 'label', required: false, type: 'string' }, { name: 'yi', required: true, type: 'float' }, { name: 'sei', required: true, type: 'float' }];
test('csv-upload: "Std err" and " STD  ERR " in one header get a visible warning that the second is not read', () => {
  const r = parse('study,yi,Std err, STD  ERR \nA,0.2,0.1,0.8\nB,0.4,0.2,0.9', cols);
  assert.match(r.warnings.join(' '), /same heading spelt differently.*NOT read/);
});
test('csv-upload: distinct headings and repeated blank headings still load as before', () => {
  assert.equal(parse('label,yi,sei\nA,0.2,0.1\nB,0.4,0.2', cols).rows.length, 2);
  assert.equal(parse('label,yi,sei,notes\nA,0.2,0.1,x\nB,0.4,0.2,y', cols).rows.length, 2);
});
test('csv-upload: the heading named as unread is the one that is not read, also when the exact name comes second', () => {
  const r = parse('label,yi,SE_I,sei\nA,0.2,0.9,0.1\nB,0.4,0.8,0.2', cols);
  assert.equal(r.rows[0].sei, 0.1); assert.match(r.warnings.join(' '), /"SE_I" is NOT read/);
});
test('csv-upload: "n" and "n (%)", "D+" and "D-" are different headings', () => {
  for (const h of ['n,n (%)', 'D+,D-']) assert.doesNotMatch(parse('label,yi,sei,' + h + '\nA,0.2,0.1,10,5\nB,0.4,0.2,12,6', cols).warnings.join(' '), /spelt differently/);
});
