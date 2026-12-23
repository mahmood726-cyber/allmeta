// umbrella-overlap against R (archived reference: umbrella-overlap-r-validation.R -> .json;
// ccaR 0.1.0 cca() from its GitHub source, base R crossprod / rowSums; R 4.5.1).
// 55 citation matrices (2-12 reviews, 3-80 primary studies, no overlap to complete overlap, and the
// 5% / 10% / 15% band cut-offs): N, r, c, the overall CCA, the overlap band, the pairwise shared-study
// matrix, each study's citation count and the number of multiply-cited studies.
// Checked through overlap() and through the page's text input (parseReviews), comma- and space-separated.
// Result: no fault; CCA agrees to 1e-15.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const U = require('../../../../shared/umbrella-overlap-v1.js');
const REF = JSON.parse(readFileSync(new URL('./umbrella-overlap-r-validation.json', import.meta.url), 'utf8'));

function check(r, c) {
  assert.equal(r.ok, true, c.name);
  assert.equal(r.nTotal, c.N, `${c.name} N`);
  assert.equal(r.nUnique, c.r, `${c.name} r`);
  assert.equal(r.nReviews, c.c, `${c.name} c`);
  assert.ok(Math.abs(r.cca - c.cca) <= 1e-15, `${c.name} CCA ${r.cca} vs ccaR ${c.cca}`);
  assert.equal(r.groove, c.band, `${c.name} band`);
  assert.deepEqual(r.matrix, c.matrix, `${c.name} pairwise matrix`);
  assert.equal(r.sharedCount, c.shared, `${c.name} multiply-cited studies`);
  c.freq.forEach((f, i) => assert.equal(r.frequency['S' + String(i + 1).padStart(3, '0')], f, `${c.name} study ${i + 1}`));
  // the most-shared list is ordered by citation count
  const top = r.mostShared.map(id => r.frequency[id]);
  assert.deepEqual(top, [...top].sort((a, b) => b - a), `${c.name} most-shared order`);
  assert.ok(r.verdict.startsWith('CCA ' + (c.cca * 100).toFixed(1) + '% — ' + c.band + ' overlap.'), `${c.name}: ${r.verdict}`);
}

test('umbrella-overlap: reference has 55 citation matrices', () => assert.equal(REF.cases.length, 55));

test('umbrella-overlap: overlap() matches ccaR and base R', () => {
  for (const c of REF.cases) check(U.overlap(c.reviews), c);
});

test('umbrella-overlap: the page text input gives the same numbers (comma- and space-separated ids)', () => {
  for (const c of REF.cases) {
    for (const sep of [', ', ' ']) {
      const text = c.reviews.map(r => r.label + ': ' + r.study_ids.join(sep)).join('\n');
      check(U.overlap(U.parseReviews(text)), c);
    }
  }
});

test('umbrella-overlap: a study id listed twice in one review is counted once (as a 0/1 citation matrix)', () => {
  const c = REF.cases.find(x => x.name === 'rand7');
  const doubled = c.reviews.map(r => ({ label: r.label, study_ids: r.study_ids.concat(r.study_ids.slice(0, 2)) }));
  check(U.overlap(doubled), c);
});
