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

// Sixth round (parser rule): every n/N pair main reads is kept. A pair that looks like a month/year date
// is kept with a warning naming it; it is left out only when the text says it is a date (a zero-padded
// month, "since/until/till/dated" before it, or the end of a range opened by such a date), and that is
// named in a warning too. Doses ("5/325 mg") are left out with a warning.
const run = t => { const w = []; const ev = plain(ctx.extractEvents(t, w)); return { ev, w: plain(w) }; };

test('date-like pairs are kept, with a warning naming each', () => {
  let r = run('Mortality ranged from 4/1950 to 9/1950 in the treatment and placebo groups, respectively. ' +
    'Hospitalizations occurred in 40/1950 and 70/1950 patients.');
  assert.deepEqual(r.ev, [{ events: 4, total: 1950 }, { events: 9, total: 1950 }, { events: 40, total: 1950 }, { events: 70, total: 1950 }]);
  assert.equal(r.w.length, 2);
  assert.match(r.w[0], /^4\/1950 looks like a date/);
  assert.match(r.w[1], /^9\/1950 looks like a date/);
  r = run('Mortality ranged from 4/1950 to 40/1950 in the treatment and placebo groups. Hospitalizations occurred in 60/1950 and 70/1950 patients.');
  assert.deepEqual(r.ev.slice(0, 2), [{ events: 4, total: 1950 }, { events: 40, total: 1950 }]);
  assert.equal(r.w.length, 1);
  r = run('Recruited from 1/2015 to 6/2018. Deaths 7/120 vs 9/118.');
  assert.deepEqual(r.ev, [{ events: 1, total: 2015 }, { events: 6, total: 2018 }, { events: 7, total: 120 }, { events: 9, total: 118 }]);
  assert.deepEqual(r.w.map(x => x.split(' ')[0]), ['1/2015', '6/2018']);
});

test('pairs the text marks as dates are left out, with a warning', () => {
  let r = run('Enrolled since 3/2016; deaths 7/120 vs 9/118.');
  assert.deepEqual(r.ev, [{ events: 7, total: 120 }, { events: 9, total: 118 }]);
  assert.equal(r.w.length, 1);
  assert.match(r.w[0], /^3\/2016 .*date.*left out/);
  r = run('Patients enrolled between 03/2015 and 12/2019 received oxycodone/paracetamol 5/325 mg. Deaths 12/150 vs 20/148.');
  assert.deepEqual(r.ev, [{ events: 12, total: 150 }, { events: 20, total: 148 }]);
  assert.deepEqual(r.w.map(x => x.split(' ')[0]), ['03/2015', '12/2019', '5/325']);
  assert.match(r.w[2], /dose/);
  // control: ordinary counts give no warning
  assert.deepEqual(run('Events: 45/2012 vs 60/2010; deaths 7/120 vs 9/118.').w, []);
});

test('dates written as dates (zero-padded month, a range opened by one) are still skipped', () => {
  assert.deepEqual(plain(ctx.extractEvents('Recruited from 01/2015 to 6/2018. Deaths 7/120 vs 9/118.')),
    [{ events: 7, total: 120 }, { events: 9, total: 118 }]);
  assert.deepEqual(plain(ctx.extractEvents('Enrolment 03/2016-11/2019; deaths 7/120 vs 9/118.')),
    [{ events: 7, total: 120 }, { events: 9, total: 118 }]);
});

test('two rare-event counts joined by "and" are counts, not a date range', () => {
  // Nothing marks these as dates (no date word, no zero-padded month), so they are read as on main.
  assert.deepEqual(plain(ctx.extractEvents('Deaths occurred in 4/1950 and 3/1948 patients, respectively. ' +
    'Hospitalizations occurred in 40/1950 and 70/1948 patients.')),
    [{ events: 4, total: 1950 }, { events: 3, total: 1948 }, { events: 40, total: 1950 }, { events: 70, total: 1948 }]);
  // control: a range opened by a zero-padded month is still a date range
  assert.deepEqual(plain(ctx.extractEvents('Enrolled between 01/2015 and 6/2018. Deaths 7/120 vs 9/118.')),
    [{ events: 7, total: 120 }, { events: 9, total: 118 }]);
});

// Fourth round: a range of counts is read as counts, as on main. (Sixth round: a range of plain m/yyyy
// pairs is kept too, with warnings; see below.)
test('"ranged from a/N ... to b/N" counts are kept; a range written as dates is still skipped', () => {
  assert.deepEqual(plain(ctx.extractEvents('Mortality ranged from 4/1950 with treatment to 9/1948 with placebo. ' +
    'Hospitalizations occurred in 40/1950 and 70/1948 patients.')),
    [{ events: 4, total: 1950 }, { events: 9, total: 1948 }, { events: 40, total: 1950 }, { events: 70, total: 1948 }]);
  assert.deepEqual(plain(ctx.extractEvents('Mortality ranged from 4/1950 to 9/1948.')),
    [{ events: 4, total: 1950 }, { events: 9, total: 1948 }]);
  assert.deepEqual(plain(ctx.extractEvents('Patients were enrolled from 03/2015 to 12/2019. Deaths 7/120 vs 9/118.')),
    [{ events: 7, total: 120 }, { events: 9, total: 118 }]);
  assert.deepEqual(plain(ctx.extractEvents('Enrolled since 3/2016; deaths 7/120 vs 9/118.')),
    [{ events: 7, total: 120 }, { events: 9, total: 118 }]);
});

test('Codex r8: "and" after a date at a clause boundary does not make the next pair a date (main keeps 4/1950)', () => {
  const warn = [];
  const ev = plain(ctx.extractEvents('Recruitment ended in 03/2015, and 4/1950 patients died in the treatment arm versus 9/1950 in the placebo arm. ' +
    'Hospitalizations occurred in 40/1950 and 70/1950 patients. RR 0.44 (95% CI 0.14 to 1.44).', warn));
  assert.deepEqual(ev.slice(0, 2), [{ events: 4, total: 1950 }, { events: 9, total: 1950 }]);
  assert.ok(warn.some(w => /^03\/2015 is written as a date/.test(w)), JSON.stringify(warn));
  assert.ok(!warn.some(w => /^4\/1950 is written as a date/.test(w)), JSON.stringify(warn));
  // control: a real date range is still left out
  assert.deepEqual(plain(ctx.extractEvents('Enrolled between 03/2015 and 12/2019. Deaths 12/150 vs 20/148.')),
    [{ events: 12, total: 150 }, { events: 20, total: 148 }]);
  assert.deepEqual(plain(ctx.extractEvents('Enrolled from 03/2015 to 12/2019. Deaths 12/150 vs 20/148.')),
    [{ events: 12, total: 150 }, { events: 20, total: 148 }]);
});
