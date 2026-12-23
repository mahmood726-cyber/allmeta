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

// Mahmood's decision (B2 mismatch 3): keep "experimental" and state the archive figure plainly.
// Source: meta-regression/validate/README-plus.md ("82,680/91,515 experimental location-scale checks",
// archive's strict comparator, 1,742 configurations). The archive itself is not in this repo.
test('label keeps "experimental" and states the archive figure without claiming parity', () => {
  assert.match(label, /Experimental/);
  assert.match(label, /82,680 of 91,515/);
  assert.match(label, /1,742 configurations/);
  assert.match(label, /strict comparator/);
  assert.match(label, /not claimed beyond/);
  assert.doesNotMatch(label, /\b(matches|reproduces|identical to|full parity)\b/i);
});
test('archive figure in the label matches its source README', () => {
  const readme = readFileSync(new URL('meta-regression/validate/README-plus.md', root), 'utf8');
  assert.match(readme, /82,680\/91,515\s+experimental location-scale checks/);
  assert.match(readme, /1,742 archive\s+configurations/);
});
