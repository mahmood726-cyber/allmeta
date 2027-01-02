// benefit-risk: entered worst and best endpoints decide a criterion's direction on their own. Before the fix a
// criterion typed `harm` with endpoints worst 0, best 1 was scored as higher-is-better, and worst = best gave every
// treatment 0.5 on that criterion, both with no remark. The scores are unchanged; the page now says so.
// Reference (exact): partial value v(x) = (x - worst) / (best - worst) cut to 0..1, and 0.5 when best = worst.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../../../../benefit-risk/presentation.js');
const BR = require('../../../../shared/benefit-risk-v1.js');
const page = readFileSync(new URL('../../../../benefit-risk/index.html', import.meta.url), 'utf8');

const crit = (type, worst, best) => [
  { id: 'eff', name: 'Response', type: 'benefit', weight: 0.5 },
  { id: 'sae', name: 'Serious AE', type, weight: 0.5, worst, best },
];

test('the engine scores a harm with best above worst as higher-is-better (pinned, unchanged)', () => {
  assert.equal(BR.partialValue(0.3, 0, 1), 0.3);   // more events = more value under these endpoints
  assert.equal(BR.partialValue(0.3, 1, 0), 0.7);   // the harm orientation needs worst above best
  assert.equal(BR.partialValue(0.3, 0.5, 0.5), 0.5);
});

test('a harm whose best endpoint is above its worst is named in a note', () => {
  assert.equal(typeof P.endpointWarning, 'function');
  const w = P.endpointWarning(crit('harm', 0, 1));
  assert.match(w, /Serious AE is marked harm/); assert.match(w, /higher values were scored as better/);
  const b = P.endpointWarning([{ id: 'eff', name: 'Response', type: 'benefit', weight: 1, worst: 1, best: 0 }]);
  assert.match(b, /Response is marked benefit/); assert.match(b, /lower values were scored as better/);
});

test('equal endpoints are named: the criterion cannot separate the treatments', () => {
  const w = P.endpointWarning(crit('harm', 0.5, 0.5));
  assert.match(w, /worst and best are both 0\.5/); assert.match(w, /scores 0\.5/);
});

test('no note for endpoints that agree with the type, or for none entered', () => {
  assert.equal(P.endpointWarning(crit('harm', 1, 0)), '');
  assert.equal(P.endpointWarning(crit('harm', undefined, undefined)), '');
  assert.equal(P.endpointWarning([{ id: 'eff', name: 'Response', type: 'benefit', weight: 1, worst: 0, best: 1 }]), '');
});

test('the page prints the note in the summary', () => {
  assert.match(page, /AlmBRPresentation\.endpointWarning\(criteria\)/);
});
