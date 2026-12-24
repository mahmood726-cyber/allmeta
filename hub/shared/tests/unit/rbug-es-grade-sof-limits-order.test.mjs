// grade-sof "Compute from effect": an estimate outside its own confidence limits, or reversed limits, was accepted.
// RR 0.5 with limits 0.8 to 0.9 on 100 per 1,000 printed "50 per 1,000 (80 to 90)": an interval that excludes its
// estimate (fault class of effectsize register rows C031 and C040).
// Reference: an interval contains its estimate by definition; the absolute-effect formulas are monotone in the ratio.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../../../grade-sof/index.html', import.meta.url), 'utf8');
const a = html.indexOf('function parseAssumedRisk'), b = html.indexOf('// GRADE 5-domain compute');
assert.ok(a > 0 && b > a);
const ctx = {}; vm.createContext(ctx);
vm.runInContext(html.slice(a, b) + ';this.detail = typeof correspondingRiskDetail === "function" ? correspondingRiskDetail : (o) => ({ text: correspondingRisk(o), why: null });', ctx);
const run = (effectType, effect, ciLo, ciHi, assumed) => ctx.detail({ effectType, effect: String(effect), ciLo: String(ciLo), ciHi: String(ciHi), assumed });

test('an estimate outside its confidence limits is refused with the three numbers', () => {
  for (const [t, e, lo, hi, p] of [['RR', 0.5, 0.8, 0.9, '100 per 1,000'], ['OR', 2.5, 0.6, 1.1, '20%'], ['HR', 0.3, 0.5, 0.9, '20%'], ['RD', 0.05, -0.05, 0.01, '72 per 1,000']]) {
    const r = run(t, e, lo, hi, p);
    assert.equal(r.text, null, t + ' ' + e + ' (' + lo + ' to ' + hi + ') gave ' + r.text);
    assert.match(r.why, /lies outside its confidence limits/);
  }
});

test('limits typed in the other order are still read as the same interval (unchanged behaviour)', () => {
  assert.equal(run('RR', 0.5, 0.9, 0.3, '100 per 1,000').text, '50 per 1,000 (30 to 90)');
  const r = run('RR', 0.95, 0.9, 0.3, '100 per 1,000');   // but the estimate must lie between them
  assert.equal(r.text, null); assert.match(r.why, /outside its confidence limits \(0\.3 to 0\.9\)/);
});

test('ordered inputs are unchanged, including an estimate equal to a limit and a zero-width interval', () => {
  assert.equal(run('RR', 0.85, 0.68, 1.05, '72 per 1,000').text, '61 per 1,000 (49 to 76)');
  assert.equal(run('OR', 2, 1.5, 3, '20%').text, '333 per 1,000 (273 to 429)');
  assert.equal(run('HR', 0.7, 0.5, 0.9, '20%').text, '145 per 1,000 (106 to 182)');
  assert.equal(run('RD', -0.02, -0.05, 0.01, '72 per 1,000').text, '52 per 1,000 (22 to 82)');
  assert.equal(run('RR', 0.5, 0.5, 0.9, '100 per 1,000').text, '50 per 1,000 (50 to 90)');
  assert.equal(run('RR', 0.5, 0.5, 0.5, '100 per 1,000').text, '50 per 1,000 (50 to 50)');
});
