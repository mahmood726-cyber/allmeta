// Benford screen: the page said "DEVIATES from Benford ... fabrication signal?" whenever the MAD was >= 0.015, whatever n.
// That limit is Nigrini's for large files: genuine Benford digits exceed it by chance 91% of the time at n = 100.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const B = createRequire(import.meta.url)('../../../../shared/benford-v1.js');

let seed = 12345;
const u = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const benford = n => Array.from({ length: n }, () => Math.pow(10, u() * 6));

test('genuine Benford samples are flagged about 5% of the time, at every sample size', () => {
  for (const n of [30, 100, 200, 500]) {
    let flagged = 0;
    for (let r = 0; r < 2000; r++) flagged += B.analyze(benford(n)).anomalous ? 1 : 0;
    assert.ok(flagged / 2000 < 0.08, `n = ${n}: ${flagged / 20}% of genuine samples flagged`);
  }
});

test('the expected MAD quoted by the page equals the simulated one', () => {
  for (const n of [100, 300]) {
    let sum = 0;
    for (let r = 0; r < 4000; r++) sum += B.analyze(benford(n)).mad;
    assert.ok(Math.abs(sum / 4000 / B.madExpected(n) - 1) < 0.03, `n = ${n}: ${sum / 4000} vs ${B.madExpected(n)}`);
  }
});

// R: x <- rep(1:9, c(38,33,22,12,14,8,9,9,5)); chisq.test(table(x), p = log10(1 + 1/1:9)) -> X-squared 5.325942, p 0.7222383; MAD 0.02014318
const counts = [38, 33, 22, 12, 14, 8, 9, 9, 5];
test('150 values, MAD above 0.015 but p not small: no deviation is claimed, and the reason is given', () => {
  const r = B.analyze(counts.flatMap((c, i) => Array(c).fill(i + 1)));
  assert.equal(r.madClass, 'Nonconformity');
  assert.ok(Math.abs(r.chi2p - 0.7222383) < 1e-6, String(r.chi2p));
  assert.equal(r.anomalous, false);
  assert.ok(!/DEVIATES|fabrication/.test(r.verdict), r.verdict);
  assert.match(r.verdict, /no evidence against Benford/);
  assert.match(r.verdict, /with 150 values, genuine Benford numbers give a MAD of about 0\.0192/);
});

test('invented (uniform) leading digits are still flagged', () => {
  const r = B.analyze(Array.from({ length: 270 }, (_, i) => 1 + i % 9));
  assert.equal(r.anomalous, true);
  assert.match(r.verdict, /DEVIATES/);
});
