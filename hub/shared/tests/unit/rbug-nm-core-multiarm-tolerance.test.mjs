// [R-package bug bench, lane nm-core] The check that a multi-arm study's contrasts agree (A-C = A-B + B-C) uses an
// absolute tolerance of 0.001 in outcome units (shared/nma-multiarm-v1.js), the same number as netmeta's
// tol.multiarm. So whether a study is refused depends on the unit the outcome is written in.
// Decision (24 Dec 2026): the page copies the R package here, so the rule stays, and a visible note says when the
// verdict is due to the unit: when the verdict would differ under a tolerance relative to the study's own
// standard errors (disagreement above 5% of the study's smallest SE).
import test from 'node:test';
import assert from 'node:assert/strict';
import NM from '../../../../shared/nma-multiarm-v1.js';

const net = (dev, s) => [
  { study: 's1', t1: 'A', t2: 'B', est: 1.0, se: 0.3 }, { study: 's1', t1: 'A', t2: 'C', est: 2.0, se: 0.3 }, { study: 's1', t1: 'B', t2: 'C', est: 1.0 - dev, se: 0.3 },
  { study: 's2', t1: 'A', t2: 'B', est: 0.9, se: 0.2 }, { study: 's3', t1: 'B', t2: 'C', est: 1.1, se: 0.2 }, { study: 's4', t1: 'A', t2: 'C', est: 2.1, se: 0.25 },
].map(r => ({ ...r, est: r.est * s, se: r.se * s }));
const SCALES = [1e-6, 1e-3, 1, 1e3, 1e6];

test('the rule itself is netmeta\'s absolute 0.001 and is unchanged', () => {
  assert.deepEqual(SCALES.map(s => NM.analyse(net(0.5, s), {}).ok), [true, true, false, false, false]);
  assert.deepEqual(SCALES.map(s => NM.analyse(net(0.0005, s), {}).ok), [true, true, true, false, false]);
});

test('a grossly inconsistent three-arm study that passes only because of the unit carries a note', () => {
  for (const s of [1e-6, 1e-3]) {
    const r = NM.analyse(net(0.5, s), {});
    assert.equal(r.ok, true);
    assert.equal((r.toleranceNotes || []).length, 1, `unit x${s}: one note`);
    const n = r.toleranceNotes[0];
    assert.equal(n.study, 's1');
    assert.equal(n.verdict, 'accepted');
    assert.ok(Math.abs(n.percentOfSmallestSe - 100 * (0.5 / 3) / 0.3) < 1e-6, String(n.percentOfSmallestSe));   // unit-free; 0.5 / 3 is the largest departure from the least-squares arm means
    assert.match(n.message, /study 's1'/);
    assert.match(n.message, /0\.001/);
    assert.match(n.message, /unit/);
    assert.equal(NM.fit(net(0.5, s), { model: 'fe' }).toleranceNotes.length, 1, 'fit() carries it too');
  }
});

test('a study agreeing to 4 significant figures that is refused only because of the unit says so in the refusal', () => {
  for (const s of [1e3, 1e6]) {
    const r = NM.analyse(net(0.0005, s), {});
    assert.equal(r.ok, false);
    assert.match(r.error, /inconsistent treatment effects/);
    assert.match(r.error, /% of the study's smallest standard error/);
    assert.match(r.error, /unit/);
  }
});

test('no note when the verdict does not depend on the unit', () => {
  // refused and far apart relative to its SEs: plain refusal
  for (const s of [1, 1e3, 1e6]) assert.doesNotMatch(NM.analyse(net(0.5, s), {}).error, /smallest standard error/);
  // accepted and close relative to its SEs: no note
  for (const s of [1e-6, 1e-3, 1]) assert.deepEqual(NM.analyse(net(0.0005, s), {}).toleranceNotes, []);
  // exactly consistent, any unit
  for (const s of SCALES) assert.deepEqual(NM.analyse(net(0, s), {}).toleranceNotes, []);
  // no multi-arm study at all
  assert.deepEqual(NM.analyse(net(0, 1).filter(r => r.study !== 's1'), {}).toleranceNotes, []);
});
