import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const M = require('../../../../shared/mh-jackknife.js');
const row = (e1, n1, e0, n0) => ({ e1, n1, e0, n0 });
const close = (a, b, tol = 1e-10) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);
const tiny = [row(1, 4, 2, 4), row(2, 4, 1, 4)];

test('hand calculation: R=(.25,.75), S=(.75,.25), df=1', () => {
  const f = M.fit(tiny);
  assert.equal(f.ok, true);
  close(f.est, 0);
  close(f.variance, Math.log(3) ** 2);
  close(f.hi, 12.7062047364321 * Math.log(3), 1e-8);
  close(f.lo, -f.hi);
  assert.equal(f.kInformative, 2);
});
test('uninformative zero-event and all-event studies are counted and excluded', () => {
  const rows = [...tiny, row(0, 10, 0, 20), row(10, 10, 20, 20)];
  const before = JSON.stringify(rows), f = M.fit(rows);
  assert.equal(f.excluded, 2);
  assert.equal(f.kInformative, 2);
  close(f.variance, M.fit(tiny).variance);
  assert.equal(JSON.stringify(rows), before);
});
test('identical informative tables legitimately have zero jackknife variance', () => {
  const f = M.fit([tiny[0], tiny[0], tiny[0]]);
  assert.equal(f.ok, true);
  close(f.est, -Math.log(3));
  close(f.variance, 0);
  close(f.lo, f.hi);
});
test('every specified no-answer condition is a failure, never a substitute', () => {
  for (const [rows, reason] of [
    [[], 'too_few_informative'], [[tiny[0]], 'too_few_informative'],
    [[row(0, 4, 1, 4), row(0, 4, 2, 4)], 'undefined_estimate'],
    [[row(1, 4, 0, 4), row(2, 4, 0, 4)], 'undefined_estimate'],
    [[row(1, 4, 0, 4), row(0, 4, 1, 4)], 'undefined_leave_one_out']
  ]) {
    const f = M.fit(rows);
    assert.equal(f.ok, false);
    assert.equal(f.reason, reason);
    assert.equal(f.est, undefined);
  }
  // Exercise the finite-interval guard through the browser math dependency.
  const context = { AlmMaCore: { _qt: () => Infinity } };
  vm.runInNewContext(fs.readFileSync(new URL('../../../../shared/mh-jackknife.js', import.meta.url), 'utf8'), context);
  assert.equal(context.AlmMHJackknife.fit(tiny).reason, 'nonfinite_interval');
});
test('invalid counts fail closed', () => {
  for (const rows of [null, [row(-1, 4, 2, 4)], [row(5, 4, 2, 4)], [row(.5, 4, 2, 4)], [row(1, Infinity, 2, 4)]])
    assert.equal(M.fit(rows).reason, 'invalid_input');
});
test('three fixed datasets agree with native metafor rma.mh to 1e-8', () => {
  const { runR } = require('../../../../benchmark/known-truth/sparse-round2/native-r.cjs');
  const sets = [tiny,
    [row(0, 100, 2, 25), row(3, 80, 1, 20), row(1, 200, 0, 50), row(0, 40, 0, 10)],
    [row(7, 25, 20, 100), row(1, 20, 12, 80), row(9, 50, 32, 200)]];
  const result = runR('parity.R', [], JSON.stringify(sets));
  const values = JSON.parse(result.stdout);
  for (let i = 0; i < sets.length; i++) {
    const f = M.fit(sets[i]);
    assert.equal(f.ok, true);
    close(f.est, values.fits[i].est, 1e-8);
    close(f.lo, values.fits[i].lo, 1e-8);
    close(f.hi, values.fits[i].hi, 1e-8);
  }
  assert.ok(values.versions.R && values.versions.metafor && values.versions.meta);
});
