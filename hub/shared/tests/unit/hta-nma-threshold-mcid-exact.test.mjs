// HTA page, NMA threshold analysis with a smallest difference that matters (nmathresh's mcid "decision" rule).
// nmathresh 0.1.6 nma_thresh solves one crossing per pair of treatments, so
//   - it misses the limit where the better of two recommended treatments pulls ahead of the other by the mcid,
//   - it reports a limit where two effects come to differ by the mcid although the one behind is still below the
//     mcid against the control (so the recommended set does not change there), and
//   - it reports no limit at all when no treatment is recommended, although a small move can create a recommendation.
// The page copied both (HTA/src/engine/nmaThreshold.js is a port). The thresholds are now the exact ones; the
// nmathresh values stay available beside them. Every exact limit is checked here by moving the study result.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const F = require(path.join(root, 'HTA/src/engine/frontierMeta.js'));
const TA = new F.ThresholdAnalysis();
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
const two = (b, c) => [{ study: 's1', t1: 'B', t2: 'A', te: b, se: Math.sqrt(0.1) }, { study: 's2', t1: 'C', t2: 'A', te: c, se: Math.sqrt(0.1) }];

test('two recommended treatments: the limit where the other one is left behind by the mcid is found', () => {
  // effects against A: B 2.0, C 2.1; mcid 0.5: both recommended. C stays in the set only while it is within 0.5 of B.
  const r = TA.phillippoThreshold(two(2.0, 2.1), { higherIsBetter: true, mcid: 0.5, reference: 'A' });
  assert.deepEqual(r.currentBest, ['B', 'C']);
  const [s1, s2] = r.thresholds;
  assert.ok(near(s2.thresholdLower, -0.6), 'C falls by 0.6 and drops out: ' + s2.thresholdLower);   // nmathresh: -1.6
  assert.deepEqual(s2.newBestLower, ['B']);
  assert.ok(near(s2.thresholdUpper, 0.4)); assert.deepEqual(s2.newBestUpper, ['C']);
  assert.ok(near(s1.thresholdLower, -0.4)); assert.deepEqual(s1.newBestLower, ['C']);
  assert.ok(near(s1.thresholdUpper, 0.6), 'B rises by 0.6 and C drops out: ' + s1.thresholdUpper);  // nmathresh: no limit
  assert.deepEqual(s1.newBestUpper, ['B']);
  // what nmathresh reports is kept, and flagged as different
  assert.ok(near(s2.nmathresh.thresholdLower, -1.6)); assert.equal(s1.nmathresh.thresholdUpper, Infinity);
  assert.equal(s1.differsFromNmathresh, true); assert.equal(s2.differsFromNmathresh, true);
  assert.equal(r.nDiffersFromNmathresh, 2);
  assert.match(r.rCode, /2 of its 2 rows differ from thresh\$thresholds/);
});

test('nothing recommended: the limits say how far a result must move before something is', () => {
  // effects 0.2 and 0.3 are both below the mcid of 0.5: the set is empty, and nmathresh reports no limit anywhere
  const r = TA.phillippoThreshold(two(0.2, 0.3), { higherIsBetter: true, mcid: 0.5, reference: 'A' });
  assert.deepEqual(r.currentBest, []);
  const [s1, s2] = r.thresholds;
  assert.ok(near(s2.thresholdUpper, 0.2)); assert.deepEqual(s2.newBestUpper, ['C']);
  assert.ok(near(s1.thresholdUpper, 0.3)); assert.deepEqual(s1.newBestUpper, ['B']);
  assert.equal(s1.thresholdLower, -Infinity); assert.equal(s2.thresholdLower, -Infinity);
  assert.equal(s2.nmathresh.thresholdUpper, Infinity);
  assert.equal(r.nSensitive, 2);     // SE 0.316: both limits lie inside the 95% interval
});

test('lower is better: the same two faults, mirrored', () => {
  const r = TA.phillippoThreshold(two(-2.0, -2.1), { higherIsBetter: false, mcid: 0.5, reference: 'A' });
  assert.deepEqual(r.currentBest, ['B', 'C']);
  assert.ok(near(r.thresholds[1].thresholdUpper, 0.6)); assert.deepEqual(r.thresholds[1].newBestUpper, ['B']);
  assert.ok(near(r.thresholds[0].thresholdLower, -0.6)); assert.deepEqual(r.thresholds[0].newBestLower, ['B']);
  const e = TA.phillippoThreshold(two(-0.2, -0.3), { higherIsBetter: false, mcid: 0.5, reference: 'A' });
  assert.deepEqual(e.currentBest, []);
  assert.ok(near(e.thresholds[1].thresholdLower, -0.2)); assert.deepEqual(e.thresholds[1].newBestLower, ['C']);
});

test('a treatment that drops below the mcid leaves an empty set, named as such (not "no limit")', () => {
  const r = TA.phillippoThreshold([{ study: 's1', t1: 'B', t2: 'A', te: 0.8, se: 0.2 }], { higherIsBetter: true, mcid: 0.5, reference: 'A' });
  assert.deepEqual(r.currentBest, ['B']);
  assert.ok(near(r.thresholds[0].thresholdLower, -0.3)); assert.deepEqual(r.thresholds[0].newBestLower, []);
  assert.equal(r.thresholds[0].thresholdUpper, Infinity); assert.equal(r.thresholds[0].newBestUpper, null);
});

test('every exact limit on the reference networks holds when the study result is moved; where nmathresh differs, its limit does not (too far out, missing, or too near)', () => {
  const ref = JSON.parse(fs.readFileSync(path.join(here, 'hta-nma-threshold-r.json'), 'utf8'));
  const sets = Object.fromEntries(ref.sets.map((s) => [s.name, s]));
  const rowsOf = (s) => s.study.map((st, i) => ({ study: st, t1: s.t1[i], t2: s.t2[i], te: s.te[i], se: s.se[i] }));
  let checked = 0, differ = 0, tooFar = 0, tooNear = 0, cases = 0;
  for (const c of ref.th) {
    if (!(c.mcid > 0)) continue;
    cases++;
    const s = sets[c.set], rows = rowsOf(s), opt = { higherIsBetter: c.higher, tau2: c.tau2, mcid: c.mcid, reference: s.trt[0] };
    const base = TA.phillippoThreshold(rows, opt);
    const perStudy = {}; rows.forEach((r) => { perStudy[r.study] = (perStudy[r.study] || 0) + 1; });
    const setAfter = (t, shift) => TA.phillippoThreshold(rows.map((r) => (r.study !== t.study ? r : Object.assign({}, r, { te: r.t1 === t.treatment ? r.te + shift : r.te - shift }))), opt).currentBest;
    base.thresholds.forEach((t) => {
      if (perStudy[t.study] !== 1) return;                       // a two-arm study is one data point
      for (const [thr, nw, nm] of [[t.thresholdLower, t.newBestLower, t.nmathresh.thresholdLower], [t.thresholdUpper, t.newBestUpper, t.nmathresh.thresholdUpper]]) {
        if (Number.isFinite(thr)) {
          assert.deepEqual(setAfter(t, thr * (1 - 1e-6)), base.currentBest, `${c.set} mcid ${c.mcid} ${t.study}: just inside ${thr}`);
          assert.deepEqual(setAfter(t, thr * (1 + 1e-6)), nw, `${c.set} mcid ${c.mcid} ${t.study}: just beyond ${thr}`);
          checked++;
        } else {
          // no limit: the set is still the same far out on that side
          assert.deepEqual(setAfter(t, (thr < 0 ? -1 : 1) * 1e3), base.currentBest, `${c.set} ${t.study}: no limit`);
        }
        if (nm !== thr && !(Number.isFinite(nm) && Number.isFinite(thr) && Math.abs(nm - thr) <= 1e-9 * Math.abs(thr))) {
          differ++;
          if (Math.abs(nm) > Math.abs(thr)) {
            // nmathresh's limit lies further out (or is "no limit"): just inside it the set has already changed
            const probe = Number.isFinite(nm) ? nm * (1 - 1e-6) : (thr < 0 ? -1 : 1) * 1e3;
            assert.notDeepEqual(setAfter(t, probe), base.currentBest, `${c.set} mcid ${c.mcid} ${t.study}: nmathresh ${nm}, exact ${thr}`);
            tooFar++;
          } else {
            // nmathresh's limit lies nearer: just beyond it the set is still the present one (two effects differ by the
            // mcid there, but the one behind has not reached the mcid against the control)
            assert.deepEqual(setAfter(t, nm * (1 + 1e-6)), base.currentBest, `${c.set} mcid ${c.mcid} ${t.study}: nmathresh ${nm}, exact ${thr}`);
            tooNear++;
          }
        }
      }
    });
  }
  assert.ok(cases >= 1, 'reference cases with a smallest difference: ' + cases);
  assert.ok(checked >= 10, 'limits checked by moving the result: ' + checked);
  if (process.env.THR_REPORT) console.log(`mcid cases ${cases}; exact limits checked ${checked}; nmathresh limits that differ ${differ}: too far out or missing ${tooFar}, too near ${tooNear}`);
  assert.equal(tooFar + tooNear, differ);
  assert.ok(tooFar > 0 && tooNear > 0);
});
