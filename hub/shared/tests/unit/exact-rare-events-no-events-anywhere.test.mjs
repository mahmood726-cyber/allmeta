// exact-rare-events: three studies with no event in either arm printed "Exact (exact1) 0, 0 to infinite, p 1.0000":
// a median odds ratio of 0 from data with no information. With an event in every participant the page showed an
// optimiser message ("function cannot be evaluated at initial parameters").
// Reference (exact): with all event counts 0 (or all equal to the arm sizes) every 2x2 table has the same
// conditional likelihood for every odds ratio, so nothing can be estimated. Other results are unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const K = require('../../../../exact-rare-events/page-kit.js');
const page = readFileSync(new URL('../../../../exact-rare-events/index.html', import.meta.url), 'utf8');
const st = rows => rows.map(([x, n, y, m]) => ({ x, n, y, m }));

test('no event in any arm of any study is refused with the reason', () => {
  assert.equal(typeof K.noInformation, 'function');
  assert.match(K.noInformation(st([[0, 50, 0, 50], [0, 80, 0, 75], [0, 40, 0, 44]])), /no study has an event in either arm/);
});

test('an event in every participant is refused with the reason', () => {
  assert.match(K.noInformation(st([[50, 50, 50, 50], [8, 8, 7, 7]])), /every participant in every study had the event/);
});

// Each study on its own has a zero column total, so none of them says anything, although the data set as a whole
// has both events and non-events. The engine stopped with "function cannot be evaluated at initial parameters".
test('studies that are each empty or each full are refused too', () => {
  assert.match(K.noInformation(st([[0, 10, 0, 12], [8, 8, 9, 9]])), /every study has either no event or an event in every participant/);
});

test('data with any information are not refused', () => {
  assert.equal(K.noInformation(st([[0, 50, 0, 50], [1, 80, 0, 75]])), '');   // one event in one study
  assert.equal(K.noInformation(st([[0, 50, 3, 50], [0, 80, 2, 75]])), '');   // one arm empty everywhere: handled by the page's own note
  assert.equal(K.noInformation(st([[50, 50, 50, 50], [8, 8, 6, 7]])), '');
});

test('the page asks before it calls the engine', () => {
  const run = page.slice(page.indexOf('function runOnce()'));
  assert.ok(run.indexOf('K.noInformation(S)') > 0 && run.indexOf('K.noInformation(S)') < run.indexOf('G.exact1('));
});
