// Input sweep r7: ctgov-extract read only classes[0].categories[0] and said nothing about the rest.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
globalThis.window = globalThis;
const X = createRequire(import.meta.url)(resolve(fileURLToPath(new URL('../../../../shared/', import.meta.url)), 'ctgov-extract.js'));
const rec = (classes) => ({ protocolSection: { identificationModule: { nctId: 'NCT00000001' } }, resultsSection: { outcomeMeasuresModule: { outcomeMeasures: [{ title: 'T', groups: [{ id: 'G1', title: 'A' }], classes }] } } });
const m = v => [{ groupId: 'G1', value: v }];
test('more than one class or category is stated, and the values returned are unchanged', () => {
  const r = X.parseResults(rec([{ title: 'Age<65', categories: [{ title: 'Resp', measurements: m('10') }, { title: 'No resp', measurements: m('90') }] }, { title: 'Age>=65', categories: [{ measurements: m('20') }] }]));
  const o = r.outcomes[0];
  assert.equal(o.groups[0].value, '10');
  assert.equal(o.warnings.length, 2); assert.match(o.warnings[0], /2 classes.*Age<65/); assert.match(o.warnings[1], /2 categories.*Resp/);
});
test('a single class with a single category has no warning', () => {
  assert.deepEqual(X.parseResults(rec([{ categories: [{ measurements: m('5') }] }])).outcomes[0].warnings, []);
});
