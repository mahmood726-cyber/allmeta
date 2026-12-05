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
