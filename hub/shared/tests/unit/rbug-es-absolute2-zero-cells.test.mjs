// Lane absolute2, effectsize register classes K9 (zero cells, impossible 2x2 counts): beta-binomial-ma.
// Pins, through the page's own code, that data with no information or impossible counts are refused with the
// reason and never turned into an estimate. Checked in Chromium on main 61e568a with the same inputs.
// Reference (exact): with no event in any arm, or an arm that is all events / all non-events in every study, the
// likelihood has no finite maximum in the log odds ratio.
import test from 'node:test';
import assert from 'node:assert/strict';
import { page } from './rbug-es-absolute2-helpers.mjs';

const fit = src => { const t = page('beta-binomial-ma', { src }); t.run(); return t.out('summary'); };

test('beta-binomial-ma: no events in any arm of any study is refused', () => {
  assert.match(fit('A,0,50,0,50\nB,0,80,0,75\nC,0,40,0,44'), /^Not fitted\. No events in any arm of any study: the data carry no information on the odds ratio\./);
});

test('beta-binomial-ma: an empty treatment arm in every study is refused as separation, not given OR = 0', () => {
  const s = fit('A,0,50,3,50\nB,0,80,2,75');
  assert.match(s, /^Not fitted\. Zero events in every treatment arm/); assert.match(s, /no finite estimate exists/);
});

test('beta-binomial-ma: events in every treatment participant is refused as separation', () => {
  assert.match(fit('A,50,50,50,50\nB,80,80,75,75'), /^Not fitted\. Every treatment participant had the event/);
});

test('beta-binomial-ma: events above the arm size are refused and the study is named', () => {
  assert.match(fit('A,60,50,0,50\nB,1,80,0,75'), /^Not fitted\. A: events_T \(60\) exceed n_T \(50\)\./);
});

test('beta-binomial-ma: identical studies still fit (no zero-width or degenerate result)', () => {
  const s = fit('A,5,50,9,50\nB,5,50,9,50\nC,5,50,9,50');
  assert.match(s, /Odds ratio 0\.506/); assert.match(s, /Profile 95% CI 0\.252 to 0\.984/);
});
