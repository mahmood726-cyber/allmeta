// grade-sof "Compute from effect" (absolute effects from a relative effect and an assumed control risk) against
// the fault classes of the effectsize register for conversions with a baseline risk:
//   C086/C087 impossible baseline risk or negative ratio accepted, C088 risk above 1 returned,
//   C124 negative risk ratio accepted, C012 baseline risk ignored, C070 absolute limits outside the possible range.
// Reference: the closed-form Cochrane Handbook 15.4.4 formulas and their exact inverses (no R needed).
// Result on the tested inputs: the page does not show these specific faults (it refuses instead of returning a number).
import test from 'node:test';
import assert from 'node:assert/strict';
import { read, load } from './rbug-es-absolute-helpers.mjs';

const html = read('grade-sof/index.html');
// Include the landed decimal-comma, grouped-thousands and rare-risk helpers.
const G = load(html, ['normaliseRiskCommas', 'readAssumedRisk', 'parseAssumedRisk', 'absoluteEffect',
  'strictNumber', 'joinSpacedThousands', 'riskDenominator', 'correspondingRiskDetail', 'correspondingRisk']);
const cr = (effectType, effect, ciLo, ciHi, assumed) => G.correspondingRisk({ effectType, effect: String(effect), ciLo: String(ciLo), ciHi: String(ciHi), assumed });

test('C086/C087: an impossible assumed risk is refused, not used', () => {
  for (const a of ['150%', '1.5', '0', '100%', '72 per 0', '1500 per 1,000', '']) assert.equal(cr('OR', 2, 1.5, 3, a), null, a);
  for (const a of ['150%', '1.4']) assert.equal(cr('RR', 0.8, 0.6, 0.9, a), null, a);
});

test('C086/C124: a negative or zero ratio (estimate or limit) is refused for RR, OR and HR', () => {
  for (const t of ['RR', 'OR', 'HR']) {
    assert.equal(cr(t, -2, 0.5, 3, '30%'), null, t + ' estimate -2');
    assert.equal(cr(t, 0, 0.5, 3, '30%'), null, t + ' estimate 0');
    assert.equal(cr(t, 0.8, -0.5, 3, '30%'), null, t + ' lower limit -0.5');
    assert.equal(cr(t, 0.8, 0.5, -3, '30%'), null, t + ' upper limit -3');
  }
});

test('C088: a risk with intervention above 1,000 per 1,000 (or below 0) is refused', () => {
  assert.equal(cr('RR', 3, 2, 4, '500 per 1,000'), null);          // 1,500 per 1,000
  assert.equal(cr('RR', 1.5, 1.2, 2.6, '40%'), null);              // upper limit 1,040 per 1,000
  assert.equal(cr('RD', -0.1, -0.2, 0.01, '72 per 1,000'), null);  // negative risk
  assert.equal(cr('RD', 0.5, 0.3, 0.95, '10%'), null);             // 1,050 per 1,000
});

test('C012: the baseline risk is used (OR to risk depends on it and inverts exactly)', () => {
  for (const p of [0.01, 0.072, 0.2, 0.5, 0.9]) for (const or of [0.11, 0.5, 1, 2, 9]) {
    const r = G.absoluteEffect('OR', or, p);
    assert.ok(r > 0 && r < 1);
    const back = (r / (1 - r)) / (p / (1 - p));          // odds ratio implied by the two risks
    assert.ok(Math.abs(back - or) < 1e-12 * Math.max(1, or), 'OR round trip at p = ' + p);
    assert.ok(Math.abs(G.absoluteEffect('RR', or, p) - or * p) < 1e-15);
    const h = G.absoluteEffect('HR', or, p);              // 1 - (1 - p)^HR inverts to HR = log(1 - r) / log(1 - p)
    if (1 - h > 1e-6) assert.ok(Math.abs(Math.log(1 - h) / Math.log(1 - p) - or) < 1e-8 * Math.max(1, or));   // skip where 1 - risk has lost its digits
  }
  assert.notEqual(cr('OR', 2, 1.5, 3, '5%'), cr('OR', 2, 1.5, 3, '50%'));
  assert.equal(cr('OR', 2, 1.5, 3, '20%'), '333 per 1,000 (273 to 429)');
  assert.equal(cr('RR', 0.85, 0.68, 1.05, '72 per 1,000'), '61 per 1,000 (49 to 76)');
  assert.equal(cr('HR', 0.7, 0.5, 0.9, '20%'), '145 per 1,000 (106 to 182)');
  // The landed rare-risk display keeps a denominator large enough to show the effect.
  assert.equal(cr('RR', 0.05, 0.03, 0.08, '0.1%'), '5 per 100,000 (3 to 8)');
});

test('C070: every printed risk lies between 0 and 100% at its displayed denominator', () => {
  let n = 0;
  for (const t of ['RR', 'OR', 'HR']) for (const p of [0.001, 0.05, 0.3, 0.7, 0.99]) for (const e of [0.05, 0.5, 1, 1.4, 3, 20]) {
    const s = cr(t, e, e / 1.5, e * 1.5, (p * 100) + '%');
    if (s == null) continue;
    n++;
    const m = s.match(/^(\d+) per ([\d,]+) \((\d+) to (\d+)\)$/);
    assert.ok(m, s);
    const [est, den, lo, hi] = m.slice(1).map(v => Number(v.replace(/,/g, '')));
    assert.ok([1000, 10000, 100000, 1000000].includes(den), s);
    assert.ok(lo >= 0 && hi <= den && lo <= est && est <= hi, t + ' ' + p + ' ' + e + ': ' + s);
  }
  assert.ok(n > 40);
});
