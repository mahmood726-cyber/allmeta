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
test('label keeps "experimental" and states the re-run counts without claiming parity', () => {
  assert.match(label, /Experimental/);
  assert.match(label, /1,731 configurations/);
  assert.match(label, /1,502/); assert.match(label, /higher in 140/); assert.match(label, /lower in none/); assert.match(label, /remaining 89/);
  assert.equal(1502 + 140 + 89, 1731);
  assert.match(label, /in all 140 an independent R evaluation/);
  assert.match(label, /82,680 of 91,515/);
  assert.match(label, /not claimed beyond/);
  assert.doesNotMatch(label, /\b(matches|reproduces|identical to|full parity)\b/i);
});
test('archive figure in the label matches its source README', () => {
  const readme = readFileSync(new URL('meta-regression/validate/README-plus.md', root), 'utf8');
  assert.match(readme, /82,680\/91,515\s+experimental location-scale checks/);
  assert.match(readme, /1,742 archive\s+configurations/);
});

// A scale intercept below -40 does not by itself mean a flat likelihood: with an uncentred moderator the slope offsets it.
// Reference case dat.demir2022/e1/alpha: intercept -53, slope 57, tau^2 up to 0.42, and a 10% change of the slope costs > 5 log-likelihood units.
test('label does not call the likelihood flat because the scale intercept is very negative', async () => {
  await import('../../../../shared/location-scale.js');
  const L = globalThis.AlmLocationScale;
  const c = JSON.parse(readFileSync(new URL('hub/shared/tests/unit/location-scale-multistart-reference.json', root), 'utf8')).cases.find((q) => q.id === 'dat.demir2022/e1/alpha');
  const X = c.x.map((v) => [1, v]), f = L.fit(c.yi, c.vi, X, X);
  assert.ok(f.alpha[0] < -40 && Math.max(...f.tau2) > 0.4, `alpha ${f.alpha}, max tau2 ${Math.max(...f.tau2)}`);
  assert.ok(f.logLik - L.logLikAt(c.yi, c.vi, X, X, [f.alpha[0], 1.1 * f.alpha[1]]) > 5);
  assert.doesNotMatch(label, /intercept is below/);
  assert.match(label, /at 0 in every study, or in all but one/);
});
