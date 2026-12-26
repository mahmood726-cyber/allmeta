// HTA Pro calibration: R-squared is not defined when the targets have no spread (one target, or several targets with
// the same observed value): R gives NaN for 1 - SSE / SST with SST = 0. The page showed "0.0000", which reads as
// "the model explains nothing" even for an exact fit. The engine must return null and the summary card must show "-".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { loadHTA, CORE, HTA_SRC } from './_hta_load.mjs';

const tailSrc = fs.readFileSync(path.join(HTA_SRC, '../../shared/upper-tail.js'), 'utf8');
const AlmTail = vm.runInNewContext(tailSrc + '; AlmTail', { Math });
const { CalibrationEngine } = loadHTA([...CORE, 'utils/mathUtils.js', 'engine/markov.js', 'engine/calibration.js'], ['CalibrationEngine'], { AlmTail });

function engineWith(predictions) {
  const eng = new CalibrationEngine();
  eng.runModelForCalibration = () => ({});
  eng.extractModelOutput = (_out, target) => predictions[target.id];
  return eng;
}
const gof = (targets, predictions) => engineWith(predictions).calculateGoodnessOfFit({}, { p: 0.1 }, targets);

test('one target: R-squared is null, not 0; the other measures are still given', () => {
  const g = gof([{ id: 'a', observed: 0.30, se: 0.05 }], { a: 0.32 });
  assert.equal(g.rSquared, null);
  assert.ok(Math.abs(g.rmse - 0.02) < 1e-12);
  assert.ok(Math.abs(g.chiSquared - 0.16) < 1e-12);
});

test('several targets with the same observed value: R-squared is null', () => {
  const g = gof([{ id: 'a', observed: 0.30, se: 0.05 }, { id: 'b', observed: 0.30, se: 0.04 }], { a: 0.32, b: 0.29 });
  assert.equal(g.rSquared, null);
});

test('a target the model gives no output for does not count towards the mean of the observed values', () => {
  // R: y <- c(0.2, 0.4); p <- c(0.25, 0.35); 1 - sum((p - y)^2) / sum((y - mean(y))^2)  = 0.75
  const g = gof([{ id: 'a', observed: 0.2, se: 0.05 }, { id: 'b', observed: 0.4, se: 0.05 }, { id: 'c', observed: 5, se: 1 }], { a: 0.25, b: 0.35, c: null });
  assert.ok(Math.abs(g.rSquared - 0.75) < 1e-12, 'R-squared ' + g.rSquared);
});

test('two targets with spread keep the usual R-squared', () => {
  const g = gof([{ id: 'a', observed: 0.2, se: 0.05 }, { id: 'b', observed: 0.4, se: 0.05 }], { a: 0.25, b: 0.35 });
  assert.ok(Math.abs(g.rSquared - 0.75) < 1e-12);
});

test('the summary card shows "-" for an undefined R-squared and 0.0000 for a real zero', () => {
  const ui = fs.readFileSync(path.join(HTA_SRC, 'ui/advancedUI.js'), 'utf8');
  const m = ui.match(/getElementById\('calib-r2'\)\.textContent = ([^;]+);/);
  assert.ok(m, 'calib-r2 assignment found');
  const show = (gofObj) => vm.runInNewContext('(' + m[1] + ')', { gof: gofObj, Number });
  assert.equal(show({ rSquared: null }), '-');
  assert.equal(show({ rSquared: 0 }), '0.0000');
  assert.equal(show({ rSquared: 0.75 }), '0.7500');
});
