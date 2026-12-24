// shared/evalue.js: an unsupported measure must be refused, not read as a risk ratio.
// (Related-package register, EValue rows 206-207: evalue() on a plain number / on a risk difference.)
// On main, eValues("RD", 0.2) returns the E-value of a risk ratio of 0.2 (9.47), and "MD", "IRR" or a
// misspelt name ("RRR") are treated the same way. The extended path (a true value or an SMD standard
// error) already refuses these with "Unsupported measure."
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const EV = require('../../../../shared/evalue.js');

test('an unsupported or misspelt measure is refused by eValues and approxRR', () => {
  for (const m of ['RD', 'MD', 'IRR', 'RRR', 'logRR', 'risk ratio']) {
    assert.throws(() => EV.eValues(m, 0.2, null, null, {}), e => e instanceof RangeError && /Unsupported measure/.test(e.message), m + ' (no CI)');
    assert.throws(() => EV.eValues(m, 2, 1.5, 2.7, {}), e => e instanceof RangeError && /Unsupported measure/.test(e.message), m + ' (with CI)');
    assert.throws(() => EV.approxRR(m, 2), e => e instanceof RangeError && /Unsupported measure/.test(e.message), m + ' approxRR');
  }
});

test('supported measures are unchanged (RR, OR, HR, SMD, d; any letter case; blank still means RR)', () => {
  const e = rr => { const a = rr >= 1 ? rr : 1 / rr; return a + Math.sqrt(a * (a - 1)); };
  assert.ok(Math.abs(EV.eValues('RR', 2, 1.5, 2.7, {}).point - (2 + Math.SQRT2)) < 1e-12);
  assert.ok(Math.abs(EV.eValues('rr', 2, null, null, {}).point - (2 + Math.SQRT2)) < 1e-12);
  assert.ok(Math.abs(EV.eValues(undefined, 2, null, null, {}).point - (2 + Math.SQRT2)) < 1e-12);
  assert.ok(Math.abs(EV.eValues('OR', 2, null, null, {}).point - e(Math.SQRT2)) < 1e-12);
  const hr = (1 - Math.pow(0.5, Math.sqrt(1.6))) / (1 - Math.pow(0.5, Math.sqrt(1 / 1.6)));
  assert.ok(Math.abs(EV.eValues('HR', 1.6, null, null, {}).point - e(hr)) < 1e-12);
  assert.ok(Math.abs(EV.eValues('SMD', 0.5, null, null, {}).point - e(Math.exp(0.455))) < 1e-12);
  assert.ok(Math.abs(EV.eValues('d', 0.5, null, null, {}).point - e(Math.exp(0.455))) < 1e-12);
  assert.ok(Math.abs(EV.approxRR('OR', 4, true) - 4) < 1e-12);
});
