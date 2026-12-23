// [B2 page-fault] The meta-regression page said its location-scale option was "checked against metafor ...
// on eight datasets". The metafor corpus fixture holds seven dataset-and-moderator combinations from five
// datasets, one moderator, ML only. The label must state what was compared. No number is computed here:
// the fixture itself came from metafor 4.8.0 (fixtures/location-scale-metafor-corpus.R).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../../../../', import.meta.url);
const html = readFileSync(new URL('meta-regression/index.html', root), 'utf8');
const corpus = JSON.parse(readFileSync(new URL('hub/shared/tests/fixtures/location-scale-metafor-corpus.json', root), 'utf8'));
const label = html.match(/Location-scale model:[\s\S]*?<\/span>/)[0];

test('location-scale label does not claim eight datasets', () => {
  assert.doesNotMatch(label, /eight datasets/i);
});
test('label count matches the corpus fixture (7 combinations, 5 datasets)', () => {
  assert.equal(Object.keys(corpus).length, 7);
  assert.match(label, /seven dataset-and-moderator combinations from five datasets/);
  assert.match(label, /one moderator/);
  assert.match(label, /maximum likelihood/);
});
