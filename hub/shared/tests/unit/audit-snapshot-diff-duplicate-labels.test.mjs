import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const D = require('../../../../shared/snapshot-diff.js');
const diff = (D.diffJson ? D : (globalThis.AlmDiff || D));

const a = { studies: [{ label: 'Smith 2010', est: 0.1 }, { label: 'Smith 2010', est: 0.5 }, { label: 'Jones 2012', est: 0.2 }] };

test('two studies with the same label are both compared', () => {
  const b = { studies: [{ label: 'Smith 2010', est: 0.1 }, { label: 'Smith 2010', est: 0.9 }, { label: 'Jones 2012', est: 0.2 }] };
  const d = diff.diffJson(a, b);
  assert.equal(d.summary.studiesChanged, 1, 'the second Smith 2010 changed 0.5 -> 0.9');
});

test('a change to the FIRST of two same-label studies is not lost', () => {
  const b = { studies: [{ label: 'Smith 2010', est: 0.7 }, { label: 'Smith 2010', est: 0.5 }, { label: 'Jones 2012', est: 0.2 }] };
  const d = diff.diffJson(a, b);
  assert.equal(d.summary.studiesChanged, 1);
});

test('a removed duplicate-label study is reported', () => {
  const b = { studies: [{ label: 'Smith 2010', est: 0.1 }, { label: 'Jones 2012', est: 0.2 }] };
  const d = diff.diffJson(a, b);
  assert.equal(d.summary.studiesRemoved, 1);
});

test('identical duplicate-label snapshots have no differences', () => {
  const d = diff.diffJson(a, JSON.parse(JSON.stringify(a)));
  assert.equal(d.summary.studiesChanged + d.summary.studiesAdded + d.summary.studiesRemoved, 0);
});

test('reordered duplicate-label studies do not crash', () => {
  const b = { studies: [a.studies[2], a.studies[0], a.studies[1]] };
  assert.doesNotThrow(() => diff.diffJson(a, b));
});
