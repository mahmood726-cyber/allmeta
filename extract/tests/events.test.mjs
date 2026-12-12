// Run from the repository root: node --test extract/tests/events.test.mjs
// (1) Event counts "n/N" feed the arm-level NMA bus (the first two pairs become the two
// arms), so month/year dates and combination doses must not be read as events.
// The Unicode minus in effects is handled separately by draft PR #942.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    function num(s)');
const end = html.indexOf('    // ---- risk-of-bias');
assert.ok(start > 0 && end > start, 'extractor markers');
const ctx = vm.createContext({});
vm.runInContext(html.slice(start, end) + '\nthis.extractEvents = extractEvents; this.extractEffects = extractEffects;', ctx);
const plain = x => JSON.parse(JSON.stringify(x));

test('dates and doses are not event counts', () => {
  const ev = plain(ctx.extractEvents('Patients enrolled between 03/2015 and 12/2019 received oxycodone/paracetamol 5/325 mg. ' +
    'Deaths occurred in 12/150 vs 20/148 patients; blood pressure 120/80 mmHg.'));
  assert.deepEqual(ev, [{ events: 12, total: 150 }, { events: 20, total: 148 }]);
});

test('control: ordinary event counts, including a total that looks like a year, are kept', () => {
  assert.deepEqual(plain(ctx.extractEvents('Events: 45/2012 in the treatment arm and 60/2010 in the control arm.')),
    [{ events: 45, total: 2012 }, { events: 60, total: 2010 }]);
});

test('rare-event counts in arms of 1900-2100 are kept when nothing says they are dates', () => {
  assert.deepEqual(plain(ctx.extractEvents('Symptomatic ICH occurred in 4/1950 vs 3/1948 patients.')),
    [{ events: 4, total: 1950 }, { events: 3, total: 1948 }]);
  assert.deepEqual(plain(ctx.extractEvents('Death in 9/2040 vs 15/2031; bleeding 30/2040 vs 25/2031.')),
    [{ events: 9, total: 2040 }, { events: 15, total: 2031 }, { events: 30, total: 2040 }, { events: 25, total: 2031 }]);
  assert.deepEqual(plain(ctx.extractEvents('Amputation: 5/2010 vs 9/1995.')),
    [{ events: 5, total: 2010 }, { events: 9, total: 1995 }]);
});

test('dates with date wording or a date range are still skipped', () => {
  assert.deepEqual(plain(ctx.extractEvents('Recruited from 1/2015 to 6/2018. Deaths 7/120 vs 9/118.')),
    [{ events: 7, total: 120 }, { events: 9, total: 118 }]);
  assert.deepEqual(plain(ctx.extractEvents('Enrolment 3/2016-11/2019; deaths 7/120 vs 9/118.')),
    [{ events: 7, total: 120 }, { events: 9, total: 118 }]);
});

test('two rare-event counts joined by "and" are counts, not a date range', () => {
  // Nothing marks these as dates (no date word, no zero-padded month), so they are read as on main.
  assert.deepEqual(plain(ctx.extractEvents('Deaths occurred in 4/1950 and 3/1948 patients, respectively. ' +
    'Hospitalizations occurred in 40/1950 and 70/1948 patients.')),
    [{ events: 4, total: 1950 }, { events: 3, total: 1948 }, { events: 40, total: 1950 }, { events: 70, total: 1948 }]);
  // control: with a date word the pair is still a date range
  assert.deepEqual(plain(ctx.extractEvents('Enrolled between 1/2015 and 6/2018. Deaths 7/120 vs 9/118.')),
    [{ events: 7, total: 120 }, { events: 9, total: 118 }]);
});

// Fourth round: "from" / "between" read a pair as a date only when a later m/yyyy closes the range,
// and a range must run forward in time; otherwise the pairs are counts, as on main.
test('"ranged from a/N ... to b/N" counts are kept; a real date range is still skipped', () => {
  assert.deepEqual(plain(ctx.extractEvents('Mortality ranged from 4/1950 with treatment to 9/1948 with placebo. ' +
    'Hospitalizations occurred in 40/1950 and 70/1948 patients.')),
    [{ events: 4, total: 1950 }, { events: 9, total: 1948 }, { events: 40, total: 1950 }, { events: 70, total: 1948 }]);
  assert.deepEqual(plain(ctx.extractEvents('Mortality ranged from 4/1950 to 9/1948.')),
    [{ events: 4, total: 1950 }, { events: 9, total: 1948 }]);
  assert.deepEqual(plain(ctx.extractEvents('Patients were enrolled from 3/2015 to 12/2019. Deaths 7/120 vs 9/118.')),
    [{ events: 7, total: 120 }, { events: 9, total: 118 }]);
  assert.deepEqual(plain(ctx.extractEvents('Enrolled since 3/2016; deaths 7/120 vs 9/118.')),
    [{ events: 7, total: 120 }, { events: 9, total: 118 }]);
});
