// grade-sof "Compute from effect" with a rare assumed risk. Hand arithmetic (Cochrane Handbook 15.4.4, RR: p x RR):
// 5 per 100,000 x 0.8 (0.6 to 1.2) = 4 (3 to 6) per 100,000. The page wrote "0 per 1,000 (0 to 0)".
// Run from the repository root: node --test hub/shared/tests/unit/grade-sof-rare-risk.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../../../grade-sof/index.html', import.meta.url), 'utf8');
const src = html.slice(html.search(/function (normaliseRiskCommas|parseAssumedRisk)/), html.indexOf('// GRADE 5-domain compute.'));
const detail = new Function(src + '; return correspondingRiskDetail;')();
const rr = (assumed, x = {}) => detail({ assumed, effectType: 'RR', effect: '0.8', ciLo: '0.6', ciHi: '1.2', ...x });

test('a rare risk keeps a denominator that shows it', () => {
  assert.equal(rr('5 per 100,000').text, '4 per 100,000 (3 to 6)');
  assert.equal(rr('0.02%').text, '2 per 10,000 (1 to 2)');
  assert.equal(rr('5 per 1,000,000').text, '4 per 1,000,000 (3 to 6)');
  assert.equal(rr('5 per 100,000', { effectType: 'OR' }).text, '4 per 100,000 (3 to 6)');
});
test('a space as the thousands separator is read as one number', () => {
  assert.equal(rr('5 per 100 000').text, '4 per 100,000 (3 to 6)');
  assert.equal(rr('72 per 1 000').text, rr('72 per 1,000').text);
  assert.equal(rr('72 per 1\u202f000').text, rr('72 per 1,000').text);
});
test('ordinary risks are still given per 1,000', () => {
  assert.equal(rr('100 per 1,000').text, '80 per 1,000 (60 to 120)');
  assert.equal(rr('1,000 per 10,000').text, '80 per 1,000 (60 to 120)');
  assert.equal(rr('7.2%').text, '58 per 1,000 (43 to 86)');
  assert.equal(rr('1 per 1,000').text, '1 per 1,000 (1 to 1)');
});
test('a refused risk names the assumed risk that was typed', () => {
  assert.match(rr('5 per 100,000', { effectType: 'RD', effect: '-0.01', ciLo: '-0.02', ciHi: '-0.001' }).why, /assumed risk of 5 per 100,000 gives/);
});
test('an assumed risk between 0.5 and 1 per 1,000 is not rounded to 1 per 1,000, and per 100.000 is per 100,000', () => {
  assert.equal(rr('8 per 10,000').text, '6 per 10,000 (5 to 10)');
  assert.equal(rr('0.08%').text, '6 per 10,000 (5 to 10)');
  assert.equal(rr('5 per 100.000').text, '4 per 100,000 (3 to 6)');
});
test('grouping with a dot is read before a full stop too, and in the count', () => {
  for (const t of ['0,5 per 1.000', '0,5 per 1.000.', '0,5 per 1.000, control', '0,5 per 1 000.', '0.5 per 1,000.'])
    assert.equal(rr(t).text, rr('0.5 per 1000').text, t);
  for (const t of ['1.000 per 10.000', '1 000 per 10 000', '1 000 per 10,000', '1.000 per 10.000.'])
    assert.equal(rr(t).text, '80 per 1,000 (60 to 120)', t);
  assert.equal(rr('0.125 per 1.000').text, rr('0.125 per 1000').text);
  assert.equal(rr('1.250 per 1000').text, rr('1.25 per 1,000').text);   // no dot grouping in the denominator
});
