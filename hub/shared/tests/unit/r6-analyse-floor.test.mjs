import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const A = require('../../../../shared/analyse-my-data.js');
const core = require('../../../../shared/ma-core.js');

const mk = (ys, ses) => ({ studies: ys.map((y, i) => ({ label: 'S' + (i + 1), yi: y, vi: ses[i] ** 2, row: i + 1 })), scale: 'identity', measure: 'MD' });

test('analyse-my-data: the Hartung-Knapp interval is never narrower than the fixed-effect-style one (same as forest-plot and GRADE)', () => {
  const fx = mk([0.2, 0.21, 0.19, 0.2], [0.2, 0.2, 0.2, 0.2]);      // phi far below 1
  const an = A.analyse(fx, {});
  const z = core.pool(fx.studies.map(s => s.yi), fx.studies.map(s => s.vi), { method: 'REML', knha: false });
  const hk = core.pool(fx.studies.map(s => s.yi), fx.studies.map(s => s.vi), { method: 'REML', knha: true });
  assert.ok(hk.ciHi - hk.ciLo < z.ciHi - z.ciLo, 'control: unfloored HK is narrower here');
  assert.ok(an.hi - an.lo >= z.ciHi - z.ciLo - 1e-12, 'page interval is not narrower than the z interval');
  assert.ok(an.pi.hi - an.pi.lo >= an.hi - an.lo - 1e-12, 'prediction interval is not narrower than the CI');
  assert.equal(an.hi, core.pool(fx.studies.map(s => s.yi), fx.studies.map(s => s.vi), { method: 'REML', knha: true, knhaFloor: true }).ciHi);
  const un = A.analyse(fx, { knhaFloor: false });
  assert.equal(un.hi, hk.ciHi, 'knhaFloor:false reproduces metafor exactly (used by the R-validation tests)');
});

test('the R check script applies the same floor, so it compares against the page', () => {
  const fx = mk([0.2, 0.21, 0.19, 0.2], [0.2, 0.2, 0.2, 0.2]);
  const table = { rows: fx.studies.map(s => ({ yi: s.yi, sei: Math.sqrt(s.vi) })) };
  const src = A.rScript.toString();
  assert.match(src, /hk_factor/);
  assert.match(src, /floored at 1/);
});
