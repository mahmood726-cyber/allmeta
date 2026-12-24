// analyse-my-data: a file with an effect and its confidence limits. The page turns the limits into a standard
// error as (upper - lower) / (2 x 1.96), that is, it takes them to be 95% limits. It did not say so anywhere, and
// there is no field for another level. A file of 90% limits then gives standard errors 16% too small
// (1.645 / 1.960 = 0.839) and nothing on the page hints at it.
// (Neighbour of row 231 of related_packages_register.csv: compute.es reads level = 0.95 as 0.95%. Here the level
// cannot be given at all, so the page must state the one it assumes.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const A = require('../../../../shared/analyse-my-data.js');
const Z = 1.959963984540054;

test('limits are read as 95% limits: SE = (upper - lower) / (2 x 1.96), on the log scale for ratios', () => {
  const t = A.parseTable('study,md,lower,upper\nA,0.5,0.1,0.9\nB,0.3,-0.1,0.7');
  const det = A.detect(t); assert.equal(det.type, 'effect-ci');
  const fx = A.toEffects(t, det, {});
  assert.ok(Math.abs(Math.sqrt(fx.studies[0].vi) - 0.8 / (2 * Z)) < 1e-12);
  const r = A.parseTable('study,or,lower,upper\nA,2,1,4\nB,1.5,0.9,2.5'), dr = A.detect(r), fr = A.toEffects(r, dr, {});
  assert.ok(Math.abs(fr.studies[0].yi - Math.log(2)) < 1e-12);
  assert.ok(Math.abs(Math.sqrt(fr.studies[0].vi) - Math.log(4) / (2 * Z)) < 1e-12);
  // what a 90% interval would need: the same limits give an SE larger by 1.960 / 1.645
  assert.ok(Math.abs((0.8 / (2 * 1.6448536269514722)) / Math.sqrt(fx.studies[0].vi) - 1.1916) < 1e-4);
});

test('the page says that it reads the limits as 95% limits and what happens otherwise', () => {
  const det = A.detect(A.parseTable('study,md,lower,upper\nA,0.5,0.1,0.9\nB,0.3,-0.1,0.7'));
  const why = det.reasons.join(' ');
  assert.match(why, /95%/);
  assert.match(why, /90%|99%|other level/);
});

test('other input types say nothing about a confidence level', () => {
  const det = A.detect(A.parseTable('study,yi,sei\nA,0.5,0.2\nB,0.3,0.2'));
  assert.equal(det.type, 'effect-se'); assert.doesNotMatch(det.reasons.join(' '), /95%/);
});
