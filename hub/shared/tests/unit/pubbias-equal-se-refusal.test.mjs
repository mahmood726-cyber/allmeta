// pubbias-tests main table with every standard error equal.
// Egger's regression, the Begg rank test, Thompson-Sharp and the automatic trim-and-fill side all need SEs that differ.
// The page stopped with one of two terse messages, and which one depended on rounding:
//   effects 0.3 -0.2 0.5 0.1 0.45 -0.4 0.8 0.22 0.05, SE 0.2 each  -> "Analysis unavailable: Singular regression design."
//   same effects, SE 0.118 each (1/0.118 rounds, the design looks non-singular) -> Egger was computed from rounding
//   error (t about 1e-9), then trim and fill stopped: "Analysis unavailable: Constant precision: side regression is singular."
// Neither says that equal SEs are the cause, nor that trim and fill with a chosen side (panel below) still works.
// R (meta 8.3-0): metabias() and trimfill() stop with "not feasible as all studies have the same precision";
// trimfill(left = TRUE) runs. (Register of faults in R package meta, row 74.)
// Now: one refusal that names the cause and what can still be run, decided before any regression is attempted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPage } from './helpers/page-vm.mjs';

const html = readFileSync(new URL('../../../../pubbias-tests/index.html', import.meta.url), 'utf8');
const E = loadPage('pubbias-tests/index.html', { shared: ['shared/ma-core.js', 'shared/selmodel.js'], pick: (s) => s.includes('__almPubBiasEngine') }).ctx.__almPubBiasEngine;
const Y = [0.3, -0.2, 0.5, 0.1, 0.45, -0.4, 0.8, 0.22, 0.05];
const rows = (se) => Y.map((te, i) => ({ te, se: typeof se === 'function' ? se(i) : se }));

test('equal SEs: one refusal naming the cause, whatever the rounding of 1/SE', () => {
  assert.equal(typeof E.equalPrecision, 'function', 'engine exposes equalPrecision()');
  for (const se of [0.2, 0.118, 0.07, 0.754, 1.028, 3]) {
    const msg = E.equalPrecision(rows(se));
    assert.match(msg, /same standard error/, `SE ${se}`);
    assert.match(msg, /Egger/); assert.match(msg, /trim and fill/i); assert.match(msg, /choose/i);
  }
  // SE 0.118: the old path computed an Egger statistic of rounding size instead of refusing.
  const noise = E.eggerGeneric(rows(0.118)).statistic;
  assert.ok(Math.abs(noise) < 1e-6, 'this input is one where the regression slips through: t = ' + noise);
});

test('SEs that differ: no refusal', () => {
  assert.equal(E.equalPrecision(rows((i) => 0.1 + 0.02 * i)), null);
  assert.equal(E.equalPrecision(rows((i) => (i === 3 ? 0.2001 : 0.2))), null);
  assert.equal(E.equalPrecision([]), null);
});

test('the main run refuses with that message before any test is computed', () => {
  const body = html.slice(html.indexOf('function runAnalysis()'), html.indexOf('function drawFunnel('));
  const at = body.indexOf('equalPrecision(rows)');
  assert.ok(at > 0, 'runAnalysis() checks equalPrecision(rows)');
  assert.ok(at < body.indexOf('eggerGeneric(rows)'), 'before Egger');
  assert.ok(at < body.indexOf('trimFill(rows)'), 'before trim and fill');
  // "Verify in R" must refuse the same inputs the main run refuses.
  const v = html.slice(html.indexOf('window.__almValidatorStudies = function'), html.indexOf('window._almLastPubbias'));
  assert.match(v, /equalPrecision\(rows\)/);
});
