// grade-sof "Compute from effect": the estimate and its limits are read as whole numbers or not at all, and a
// refusal says why. Found while running the bug classes of the audit of R package meta through the page
// (register row 114: impossible risks accepted without warning; rows 43-45: absolute effects).
// Before the fix (main fcd0b4e) parseFloat read the digits before the first character it did not know:
//   RR "1,5" (0.9 to 2.1), assumed 100 per 1,000 -> "100 per 1,000 (90 to 210)"   (RR read as 1; true 150)
//   RR 0.5 ("0,3" to "0,8"), assumed 200 per 1,000 -> "100 per 1,000 (0 to 0)"    (limits read as 0)
//   RR 0.5 (0.3x to 0.8)                           -> "100 per 1,000 (60 to 160)" (0.3x read as 0.3)
//   assumed "-0.2"                                 -> read as 0.2
// and every refusal gave one general message, also when RR 3 on an assumed risk of 500 per 1,000 implies 1,500
// per 1,000. Hand values: 0.1 * 1.5 = 0.15; 0.2 * 0.5 = 0.1, 0.2 * 0.3 = 0.06, 0.2 * 0.8 = 0.16.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage } from './helpers/page-vm.mjs';

const page = loadPage('grade-sof/index.html', { shared: ['shared/ma-pooled-v1.js'], pick: (s) => s.includes('"grade-sof-v1"') && s.includes('function outcomeFromPooled') });
const abs = (o) => page.ctx.__almSofAbs(o);
const why = (o) => page.ctx.__almSofAbsWhy(o);
const base = { assumed: '200 per 1,000', effectType: 'RR', effect: '0.5', ciLo: '0.3', ciHi: '0.8' };

test('a decimal comma in the estimate or a limit is refused, not read as the digits before the comma', () => {
  assert.equal(abs({ assumed: '100 per 1,000', effectType: 'RR', effect: '1,5', ciLo: '0.9', ciHi: '2.1' }), null);
  assert.equal(abs({ ...base, ciLo: '0,3', ciHi: '0,8' }), null);
  assert.equal(abs({ ...base, ciHi: '0,8' }), null);
  assert.match(why({ ...base, ciLo: '0,3' }), /'0,3'.*decimal point/);
});

test('a field that only starts like a number is refused', () => {
  for (const bad of ['0.3x', '0.3 to 0.8', '0.3;', '1/3', '0x1', 'Infinity', 'NaN', '.', '--0.3', '0.3%']) {
    assert.equal(abs({ ...base, ciLo: bad }), null, bad);
    assert.ok(why({ ...base, ciLo: bad }).includes("'" + bad + "'"), bad + ': ' + why({ ...base, ciLo: bad }));
  }
});

test('numbers in the usual spellings are read as before', () => {
  for (const o of [base, { ...base, effect: ' 0.5 ', ciLo: '.3', ciHi: '8e-1' }, { ...base, effect: '+0.5', ciLo: '0.30', ciHi: '0.8' }, { ...base, ciLo: '0.8', ciHi: '0.3' }])
    assert.equal(abs(o), '100 per 1,000 (60 to 160)', JSON.stringify(o));
  assert.equal(abs({ assumed: '72 per 1,000', effectType: 'RR', effect: '0.85', ciLo: '0.68', ciHi: '1.06' }), '61 per 1,000 (49 to 76)');
  assert.equal(abs({ assumed: '20%', effectType: 'OR', effect: '0.8', ciLo: '0.6', ciHi: '1.1' }), '167 per 1,000 (130 to 216)');
  assert.equal(abs({ assumed: '0.3', effectType: 'HR', effect: '0.7', ciLo: '0.5', ciHi: '0.9' }), '221 per 1,000 (163 to 275)');
  assert.equal(abs({ assumed: '200 per 1,000', effectType: 'RD', effect: '-0.05', ciLo: '-0.1', ciHi: '0.02' }), '150 per 1,000 (100 to 220)');
  assert.equal(why(base), null);
});

test('a negative assumed risk is refused, not read without its sign', () => {
  for (const a of ['-0.2', '\u22120.2', '-20%', '- 200 per 1,000']) { assert.equal(abs({ ...base, assumed: a }), null, a); assert.match(why({ ...base, assumed: a }), /negative/); }
});

test('register row 114: an impossible risk is refused with the reason and the numbers', () => {
  const o = { assumed: '500 per 1,000', effectType: 'RR', effect: '3', ciLo: '2', ciHi: '4' };
  assert.equal(abs(o), null);
  assert.match(why(o), /RR 3 .*500 per 1,000.*1,?500 per 1,000/);
  assert.match(why(o), /above 1,000 per 1,000|above 100%/);
  const upper = { assumed: '500 per 1,000', effectType: 'RR', effect: '1.5', ciLo: '1.2', ciHi: '2.5' };
  assert.match(why(upper), /2\.5/); assert.match(why(upper), /1,?250 per 1,000/);
  const rd = { assumed: '200 per 1,000', effectType: 'RD', effect: '-5', ciLo: '-10', ciHi: '2' };
  assert.match(why(rd), /below 0/); assert.match(why(rd), /proportion/);
});

test('each other refusal names its cause', () => {
  assert.match(why({ ...base, effectType: 'MD' }), /RR, OR, HR or RD/);
  assert.match(why({ ...base, assumed: 'high' }), /assumed risk/);
  assert.match(why({ ...base, ciLo: '' }), /confidence limits/);
  assert.match(why({ ...base, effect: '-0.5' }), /above 0/);
  assert.match(why({ ...base, ciLo: '0' }), /above 0/);
});
