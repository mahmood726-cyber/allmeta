// Related-package register, lane dta. mada 0.5.12 binomCI() (R/basics.R), used by madad(), crosshair() and forest():
//   row 179  method "modified jeffreys": for x = 0 the LOWER limit is set to 1 - (alpha/2)^(1/n) and for x = n the
//            UPPER limit to (alpha/2)^(1/n). Brown, Cai and DasGupta (2001) put them the other way round
//            (0 events: 0 to 1 - (alpha/2)^(1/n); n events: (alpha/2)^(1/n) to 1). R's interval for 0/10 is
//            0.308 to 0.217: lower above upper, estimate 0 outside.
//   row 185  method "arcsine": sin(asin(sqrt(p~)) -+ z/(2 sqrt(n)))^2 with no stop at angle 0 or pi/2, so for 0/10
//            the lower limit is 0.015 instead of 0 (and for 10/10 the upper limit is 0.985 instead of 1).
//   row 186  method "logit": log(0/n) for 0 events; R prints 0 and NaN.
// dta-sroc/phm-panel.js copies binomCI() value for value on purpose (dta-phm-r.test.mjs compares 128,442 values with
// R, NaN included). Standing rule: keep R's value and say so, with the standard value beside it. This file checks
// that madad() reports those cases in intervalNotes and that the panel prints them.
// From the panel, 0 or n events cannot be reached (phm() refuses a zero cell without correction first); the arcsine
// case can: 0 true positives and 2 false negatives with the default correction is 0.5/3.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../../../../dta-sroc/phm-panel.js');
const Z = 1.959963984540054, near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
const STUDIES = [{ label: 'A', TP: 0, FN: 10, FP: 3, TN: 20 }, { label: 'B', TP: 10, FN: 0, FP: 4, TN: 30 }, { label: 'C', TP: 12, FN: 3, FP: 4, TN: 30 }, { label: 'D', TP: 20, FN: 6, FP: 5, TN: 41 }];
const note = (d, study, quantity) => (d.intervalNotes || []).find((n) => n.study === study && n.quantity === quantity);

test('row 179, modified Jeffreys at 0/10 and 10/10: rows keep R\'s interval, the note gives the standard one', () => {
  const d = P.madad(STUDIES, { control: 'none', method: 'modified jeffreys' });
  const u = 1 - Math.pow(0.025, 1 / 10);                                  // 0.3084971078
  // what R prints (register evidence: "0/10: lower limit 0.31")
  assert.ok(near(d.rows[0].sensCI[0], u) && d.rows[0].sensCI[1] < d.rows[0].sensCI[0], 'R: lower limit above the upper');
  assert.ok(near(d.rows[1].sensCI[1], 1 - u) && d.rows[1].sensCI[0] > d.rows[1].sensCI[1]);
  assert.ok(Array.isArray(d.intervalNotes), 'madad() must return intervalNotes');
  const a = note(d, 'A', 'sensitivity'), b = note(d, 'B', 'sensitivity');
  assert.ok(a && b, 'notes for the 0/10 and the 10/10 sensitivity');
  assert.ok(a.standard[0] === 0 && near(a.standard[1], u), `0/10 standard ${a.standard}`);
  assert.ok(near(b.standard[0], 1 - u) && b.standard[1] === 1, `10/10 standard ${b.standard}`);
  assert.deepEqual(a.r, d.rows[0].sensCI);
  assert.equal(note(d, 'C', 'sensitivity'), undefined, '12/15 is not a special case');
  const text = P.intervalNoteText(d.intervalNotes);
  assert.match(text, /A, sensitivity 0\/10: 0\.000 to 0\.308 \(R: 0\.308 to 0\.217\)/);
  assert.match(text, /B, sensitivity 10\/10: 0\.692 to 1\.000 \(R: 0\.783 to 0\.692\)/);
  assert.match(text, /values shown are R's/);
});

test('row 185, arcsine: limit that turns back at 0 or 1 is reported, with 0 or 1 as the standard limit', () => {
  const d = P.madad(STUDIES, { control: 'none', method: 'arcsine' });
  const ang = Math.asin(Math.sqrt(0.375 / 10.75)), h = 0.5 * Z / Math.sqrt(10);
  assert.ok(ang - h < 0);
  assert.ok(near(d.rows[0].sensCI[0], Math.pow(Math.sin(ang - h), 2)) && near(d.rows[0].sensCI[0], 0.0148157098, 1e-9), 'R: 0.015 for 0/10');
  const a = note(d, 'A', 'sensitivity'), b = note(d, 'B', 'sensitivity');
  assert.ok(a && a.standard[0] === 0 && near(a.standard[1], d.rows[0].sensCI[1]));
  assert.ok(b && b.standard[1] === 1 && near(b.standard[0], d.rows[1].sensCI[0]) && d.rows[1].sensCI[1] < 0.986);
  // reachable from the panel: 0 TP and 2 FN with 0.5 added to every cell is 0.5/3
  const small = [{ label: 'S', TP: 0, FN: 2, FP: 3, TN: 20 }, ...STUDIES.slice(2)];
  const e = P.madad(small, { method: 'arcsine' }), s = note(e, 'S', 'sensitivity');
  const a2 = Math.asin(Math.sqrt(0.875 / 3.75)), h2 = 0.5 * Z / Math.sqrt(3);
  assert.ok(near(e.rows[0].sensCI[0], Math.pow(Math.sin(a2 - h2), 2)) && e.rows[0].sensCI[0] > 0.0037);
  assert.ok(s && s.standard[0] === 0 && s.x === 0.5 && s.n === 3);
  assert.match(P.intervalNoteText(e.intervalNotes), /S, sensitivity 0\.5\/3: 0\.000 to 0\.769 \(R: 0\.004 to 0\.769\)/);
});

test('row 186, logit at 0 or n events: R\'s 0 and NaN are kept and named as not defined', () => {
  const d = P.madad(STUDIES, { control: 'none', method: 'logit' });
  assert.ok(d.rows[0].sensCI[0] === 0 && Number.isNaN(d.rows[0].sensCI[1]));
  const a = note(d, 'A', 'sensitivity');
  assert.ok(a && Number.isNaN(a.standard[0]) && Number.isNaN(a.standard[1]));
  assert.match(P.intervalNoteText(d.intervalNotes), /not defined for 0 or n events/);
});

test('no note where R\'s interval is the standard one', () => {
  for (const method of ['wilson', 'clopper-pearson', 'wald', 'agresti-coull', 'jeffreys', 'modified wilson']) assert.deepEqual(P.madad(STUDIES, { control: 'none', method }).intervalNotes, [], method);
  for (const method of ['modified jeffreys', 'logit', 'arcsine']) assert.deepEqual(P.madad(STUDIES.slice(2).concat(STUDIES.slice(2)), { method }).intervalNotes, [], method);
  assert.equal(P.intervalNoteText([]), '');
});

test('the panel prints the note', () => {
  const src = readFileSync(new URL('../../../../dta-sroc/phm-panel.js', import.meta.url), 'utf8');
  assert.match(src, /id="dtaphm-interval-note" class="dtaphm-warn">' \+ esc\(intervalNoteText\(d\.intervalNotes\)\)/);
});

// Second review (REVIEW_C #1638, nit 2): the CSV export wrote R's turned-back arcsine limit with no note, so an
// exported table lost the warning the panel shows. The export must carry the note too: on the affected rows (with
// the standard interval) and as a line of its own with the full sentence.
function parseCsv(text) {            // RFC 4180: quoted fields, doubled quotes
  return text.trim().split('\n').map((line) => { const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) { const ch = line[i];
      if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch; }
    out.push(cur); return out; });
}
test('CSV export: the affected rows and a note line carry the interval note (arcsine case reachable from the panel)', () => {
  const small = [{ label: 'S', TP: 0, FN: 2, FP: 3, TN: 20 }, ...STUDIES.slice(2)], opts = { method: 'arcsine' };
  const descr = P.madad(small, opts), model = P.phm(small, opts);
  assert.equal(descr.intervalNotes.length, 1);
  const rows = parseCsv(P.toCSV({ model, descr }));
  rows.forEach((r) => assert.equal(r.length, 7, r.join('|')));
  // by hand: 0.5/3 with the arcsine method; the lower angle is below 0, so the standard limit is 0 and R's turns back
  const a2 = Math.asin(Math.sqrt(0.875 / 3.75)), h2 = 0.5 * Z / Math.sqrt(3), rLower = Math.pow(Math.sin(a2 - h2), 2), upper = Math.pow(Math.sin(a2 + h2), 2);
  assert.ok(a2 - h2 < 0 && near(rLower, 0.0038, 5e-5) && near(upper, 0.7694, 5e-5));
  const hit = rows.find((r) => r[0] === 'study' && r[1] === 'S: sensitivity');
  assert.ok(near(Number(hit[3]), rLower) && near(Number(hit[4]), upper), 'the row keeps R\'s limits');
  assert.match(hit[6], /^arcsine; the limits in this row are R's \(mada 0\.5\.12\); standard interval 0 to 0\.769\d+$/, hit[6]);
  assert.ok(near(Number(hit[6].match(/standard interval (\S+) to (\S+)$/)[2]), upper));
  // rows without a note keep the plain method name
  for (const r of rows.filter((x) => x[0] === 'study' && /: (sensitivity|specificity|false positive rate)$/.test(x[1]) && x !== hit)) assert.equal(r[6], 'arcsine', r[1]);
  const line = rows.filter((r) => r[0] === 'note');
  assert.equal(line.length, 1);
  assert.equal(line[0][1], 'study intervals');
  assert.equal(line[0][6], P.intervalNoteText(descr.intervalNotes));
  assert.match(line[0][6], /lets the limit turn back.*S, sensitivity 0\.5\/3: 0\.000 to 0\.769 \(R: 0\.004 to 0\.769\)/);
});

test('CSV export: modified Jeffreys and logit rows carry their notes; no note line when R\'s intervals are the standard ones', () => {
  // these two cannot be reached from the panel (phm() refuses a zero cell without correction), so the model is fitted
  // to corrected data and combined with the uncorrected description
  const model = P.phm(STUDIES, {});
  const mj = parseCsv(P.toCSV({ model, descr: P.madad(STUDIES, { control: 'none', method: 'modified jeffreys' }) }));
  const u = 1 - Math.pow(0.025, 1 / 10);
  const a = mj.find((r) => r[1] === 'A: sensitivity'), b = mj.find((r) => r[1] === 'B: sensitivity');
  assert.match(a[6], /^modified jeffreys; the limits in this row are R's \(mada 0\.5\.12\); standard interval 0 to 0\.308\d+$/);
  assert.ok(near(Number(a[6].split(' to ')[1]), u));
  assert.match(b[6], /standard interval 0\.691\d+ to 1$/);
  assert.equal(mj.filter((r) => r[0] === 'note').length, 1);
  const lg = parseCsv(P.toCSV({ model, descr: P.madad(STUDIES, { control: 'none', method: 'logit' }) }));
  assert.match(lg.find((r) => r[1] === 'A: sensitivity')[6], /^logit; the limits in this row are R's \(mada 0\.5\.12\); the logit interval is not defined for 0 or n events$/);
  const plain = parseCsv(P.toCSV({ model, descr: P.madad(STUDIES, { method: 'wilson' }) }));
  assert.equal(plain.filter((r) => r[0] === 'note').length, 0);
  plain.filter((r) => r[0] === 'study' && /: sensitivity$/.test(r[1])).forEach((r) => assert.equal(r[6], 'wilson'));
  // an export made from a description without intervalNotes (older caller) still works
  const d = P.madad(STUDIES, { method: 'wilson' }); delete d.intervalNotes;
  assert.match(P.toCSV({ model, descr: d }), /^section,item,estimate/);
});

// Second review (#1638, nit 1): for n of n events R prints NaN twice, not "0 and NaN".
test('logit note says what R prints in each case (0 and NaN for 0 events, NaN twice for n of n)', () => {
  const d = P.madad(STUDIES, { control: 'none', method: 'logit' });
  assert.ok(Number.isNaN(d.rows[1].sensCI[0]) && Number.isNaN(d.rows[1].sensCI[1]), 'B is 10/10: NaN twice');
  assert.match(P.intervalNoteText(d.intervalNotes), /R prints 0 and NaN for 0 events and NaN twice for n of n events/);
});
