// shared/prior-elicitation.js must report each family's smallest squared error, not a local minimum.
// When three or more elicited values fit no family well, the squared error on the probability scale has several
// local minima: a smooth fit, and steep fits that pass through two neighbouring points. The reference values below
// are from base R (optim with many starts over pnorm / pt / pgamma / plnorm / pbeta; no SHELF), script
// hard-checks/exact-refs-2027-01-01/pe_ref.R. Before the fix, the first elicitation's mirrored log-normal was reported
// with 0.1247 (true minimum 0.03004) and the second's normal with 0.1049 (true minimum 0.08745).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const P = createRequire(import.meta.url)('../../../../shared/prior-elicitation.js');

const A = { vals: [0.10463160012848677, 0.14806360021699222, 0.44883131159935147], probs: [0.11636776065453888, 0.6648111332290082, 0.8266706205310448], lower: 0, upper: 0.7779877011012286, tdf: 3 };
const B = { vals: [0.7529566261917353, 0.8715244887862355, 1.3846503829117864, 2.005210499372333, 2.574702774826437, 2.6461438009049743], probs: [0.0448121842276305, 0.5314958266735269, 0.7621133614003264, 0.8676247700839437, 0.8958888004068554, 0.9500379651086852], lower: 0, upper: 3.9998951367568223, tdf: 10 };

test('three values: the mirrored log-normal reaches the same minimum as the other two-parameter families', () => {
  const r = P.fitdist(A);
  for (const fam of ['normal', 'gamma', 'lognormal', 'beta', 'mirrorgamma', 'mirrorlognormal'])
    assert.ok(r.ssq[fam] <= 0.0300430737870931 + 1e-9, fam + ' squared error ' + r.ssq[fam] + ' is above R\'s minimum 0.03004307');
  assert.ok(r.ssq.t <= 0.0299071117844709 + 1e-9 && r.ssq.logt <= 0.0288415649191914 + 1e-9 && r.ssq.mirrorlogt <= 0.029992390192386 + 1e-9);
});

test('six values: every family is at or below the smallest squared error R finds', () => {
  const r = P.fitdist(B);
  const ref = { normal: 0.0874486011307832, t: 0.0874470648009271, gamma: 0.0874486010691111, lognormal: 0.0825165746185248, logt: 0.0801016219102116, beta: 0.0874486011276902,
    mirrorgamma: 0.0874486011307832, mirrorlognormal: 0.0874486011307832, mirrorlogt: 0.0874486011307832 };   // mirrored: the steep fit through the first two points
  for (const fam of Object.keys(ref)) assert.ok(r.ssq[fam] <= ref[fam] + 1e-9, fam + ' squared error ' + r.ssq[fam] + ' is above ' + ref[fam]);
  assert.equal(r.best, 'logt');
});

test('an elicitation with one smooth minimum is unchanged by the extra starts', () => {
  const r = P.fitdist({ vals: [20, 25, 35], probs: [0.25, 0.5, 0.75], lower: 0, upper: 100 });
  const was = { normal: 0.004375795177731751, t: 0.004270130861554134, gamma: 0.0024225486237571857, lognormal: 0.0016439704805113488, logt: 0.0015948551614147406,
    beta: 0.0030625039998214837, mirrorgamma: 0.005175747833182382, mirrorlognormal: 0.005591532030968005, mirrorlogt: 0.005469646381008306 };
  for (const fam of Object.keys(was)) assert.ok(Math.abs(r.ssq[fam] - was[fam]) < 1e-15, fam);
  assert.ok(Math.abs(r.fits.lognormal.params.meanlog - 3.2508520751624803) < 1e-12 && Math.abs(r.fits.lognormal.params.sdlog - 0.4201702062967275) < 1e-12);
  assert.equal(r.best, 'logt');
});
