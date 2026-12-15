// multi-outcome-nma: a 3-arm trial entered as all three pairwise rows (A-B, A-C, B-C).
// The engine gives a study's rows the shared-arm structure (1 on the diagonal, 1/2 off), which only holds
// for rows that share the first-listed arm. Three pairwise rows were fitted as a 4-arm hub, so the B-C row
// counted the trial's evidence twice, and rows whose effects do not add up (B-C != A-C - A-B) went through.
// netmeta (R 4.6.0, netmeta 3.x; workBatch mnma3.R) on the same input:
//   - all three rows, consistent: accepted (the redundant row carries no new effect information);
//   - all three rows, B-C changed to 0.9: "Problem in multi-arm studies! Study with inconsistent
//     treatment estimates: 'S1'" (tol.multiarm 0.001);
//   - only A-B and B-C for a 3-arm study: "Study 'S1' has a wrong number of comparisons".
// The engine now does the same: consistent full sets are cut to the rows against the first-listed arm
// (with a note), inconsistent ones and other row sets that are not a shared-arm set are refused, naming the study.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('../../../../shared/multi-outcome-nma.js');

const row = (a, b, y1, y2, s = 0.2) => ({ trtA: a, trtB: b, outcomes: [{ yi: y1, sei: s }, { yi: y2, sei: s }] });
const others = [
  { id: 'S2', contrasts: [row('A', 'B', 0.4, 0.3, 0.15)] },
  { id: 'S3', contrasts: [row('A', 'C', 0.9, 0.7)] },
  { id: 'S4', contrasts: [row('A', 'B', 0.6, 0.2, 0.25)] },
  { id: 'S5', contrasts: [row('B', 'C', 0.2, 0.5, 0.3)] },
];
const hub = { id: 'S1', contrasts: [row('A', 'B', 0.5, 0.2), row('A', 'C', 0.8, 0.6, 0.25)] };
const fitOf = (s1) => M.fit([s1].concat(others), ['A', 'B', 'C'], { K: 2 });

test('all three pairwise rows of a consistent 3-arm trial fit as its two shared-arm rows, with a note', () => {
  const ref = fitOf(hub);
  assert.equal(ref.ok, true);
  const full = fitOf({ id: 'S1', contrasts: hub.contrasts.concat([row('B', 'C', 0.3, 0.4)]) });
  assert.equal(full.ok, true, full.error);
  for (let k = 0; k < 2; k++) for (const t of ['B', 'C']) {
    assert.ok(Math.abs(full.effects[k][t].estimate - ref.effects[k][t].estimate) < 1e-12);
    assert.ok(Math.abs(full.effects[k][t].se - ref.effects[k][t].se) < 1e-12);
  }
  assert.equal(full.n_contrasts, ref.n_contrasts);
  assert.match((full.notes || []).join(' '), /S1.*B vs C/);
});

test('rows given the other way round (C-B) are read as the same comparison', () => {
  const full = fitOf({ id: 'S1', contrasts: hub.contrasts.concat([row('C', 'B', -0.3, -0.4)]) });
  assert.equal(full.ok, true, full.error);
});

test('an inconsistent 3-arm trial is refused, naming the study and outcome (netmeta: inconsistent treatment estimates)', () => {
  const bad = fitOf({ id: 'S1', contrasts: hub.contrasts.concat([row('B', 'C', 0.9, 0.4)]) });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /S1/);
  assert.match(bad.error, /outcome 1/);
  assert.match(bad.error, /do not add up|inconsistent/);
});

test('A-B and B-C only (no shared first arm) is refused (netmeta: wrong number of comparisons)', () => {
  const bad = fitOf({ id: 'S1', contrasts: [row('A', 'B', 0.5, 0.2), row('B', 'C', 0.3, 0.4)] });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /S1/);
});

test('the same comparison twice in one study is refused', () => {
  const bad = fitOf({ id: 'S1', contrasts: [row('A', 'B', 0.5, 0.2), row('A', 'B', 0.4, 0.2)] });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /S1/);
});

test('a usual shared-arm 3-arm study is unchanged and has no note', () => {
  const f = fitOf(hub);
  assert.equal(f.ok, true);
  assert.equal((f.notes || []).length, 0);
});

// Follow-up. netmeta's check is on the projection residuals TE - B ginv(B) TE (chkmultiarm), not on the
// gap to the first-listed arm: for 3 arms each residual is 1/3 of the loop gap. netmeta 3.7.0 (R 4.6.0,
// this S1 with S2-S5 above): B-C 0.299, 0.301, 0.302, 0.3029 accepted; 0.304, 0.305 refused.
test('pairwise rows within netmeta tolerance are accepted (residual check as chkmultiarm)', () => {
  const ref = fitOf(hub);
  for (const bc of [0.299, 0.301, 0.302, 0.3029]) {
    const f = fitOf({ id: 'S1', contrasts: hub.contrasts.concat([row('B', 'C', bc, 0.4)]) });
    assert.equal(f.ok, true, bc + ': ' + f.error);
    assert.ok(Math.abs(f.effects[0].B.estimate - ref.effects[0].B.estimate) < 1e-12);
  }
  for (const bc of [0.304, 0.305]) {
    const f = fitOf({ id: 'S1', contrasts: hub.contrasts.concat([row('B', 'C', bc, 0.4)]) });
    assert.equal(f.ok, false, String(bc));
  }
});

test('a single-row study comparing an arm with itself is refused', () => {
  const f = M.fit([{ id: 'S1', contrasts: [row('B', 'B', 0.5, 0.5)] }, { id: 'S2', contrasts: [row('A', 'B', 0.4, 0.4)] }], ['A', 'B'], { K: 2 });
  assert.equal(f.ok, false);
  assert.match(f.error, /S1/);
  assert.match(f.error, /itself/);
});

// Third round: an outcome not reported for every arm is checked on the rows it has, with the same
// least-squares residuals (netmeta drops the missing comparisons and accepts this triangle: B-C 0.302).
test('a 4-arm study with an outcome missing for one arm uses the residual check on the rows given', () => {
  const na = { yi: NaN, sei: NaN };
  const r2 = (a, b, o1, o2) => ({ trtA: a, trtB: b, outcomes: [o1, o2] });
  const o = (y, s) => ({ yi: y, sei: s });
  const S1 = { id: 'S1', contrasts: [r2('A', 'B', o(0.5, 0.2), o(0.2, 0.2)), r2('A', 'C', o(0.8, 0.25), o(0.6, 0.25)),
    r2('A', 'D', na, o(0.9, 0.2)), r2('B', 'C', o(0.302, 0.2), o(0.4, 0.2)), r2('B', 'D', na, o(0.7, 0.2)), r2('C', 'D', na, o(0.3, 0.2))] };
  const S2 = { id: 'S2', contrasts: [r2('A', 'D', o(1.0, 0.2), o(0.8, 0.2))] };
  const f = M.fit([S1, S2], ['A', 'B', 'C', 'D'], { K: 2 });
  assert.equal(f.ok, true, f.error);
  const bad = M.fit([{ id: 'S1', contrasts: S1.contrasts.map((r, i) => i === 3 ? r2('B', 'C', o(0.305, 0.2), o(0.4, 0.2)) : r) }, S2], ['A', 'B', 'C', 'D'], { K: 2 });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /outcome 1/);
});

// Fourth round: the first-listed arm (D) lacks outcome 1, but A has rows to every arm that has it.
// netmeta 3.7.0 accepts both outcomes (workN/r4-951.R). The shared arm is now chosen per study: the first
// arm whose rows to every other arm are given wherever a row between two other arms is given.
test('a full pairwise set whose first-listed arm lacks an outcome uses another shared arm', () => {
  const na = { yi: NaN, sei: NaN };
  const o = (y, s) => ({ yi: y, sei: s });
  const r2 = (a, b, o1, o2) => ({ trtA: a, trtB: b, outcomes: [o1, o2] });
  const S1 = { id: 'S1', contrasts: [r2('D', 'A', na, o(-0.9, 0.2)), r2('A', 'B', o(0.5, 0.2), o(0.2, 0.2)),
    r2('A', 'C', o(0.8, 0.2), o(0.6, 0.2)), r2('B', 'C', o(0.3, 0.2), o(0.4, 0.2)),
    r2('B', 'D', na, o(0.7, 0.2)), r2('C', 'D', na, o(0.3, 0.2))] };
  const S2 = { id: 'S2', contrasts: [r2('A', 'D', o(1.0, 0.2), o(0.8, 0.2))] };
  const f = M.fit([S1, S2], ['A', 'B', 'C', 'D'], { K: 2 });
  assert.equal(f.ok, true, f.error);
  for (const [t, est] of [['B', 0.5], ['C', 0.8], ['D', 1.0]]) {
    assert.ok(Math.abs(f.effects[0][t].estimate - est) < 1e-9, t + ' ' + f.effects[0][t].estimate);
    assert.ok(Math.abs(f.effects[0][t].se - 0.2) < 1e-9, t + ' se ' + f.effects[0][t].se);
  }
  assert.match((f.notes || []).join(' '), /rows against A/);
});

// Fifth round: an outcome missing on some rows is judged per outcome, as netmeta judges each outcome's
// network on its own. A 3-arm study reporting outcome 1 only for A-B and outcome 2 only for B-C was refused
// ("2 rows for 3 arms"), and A-B, A-C (outcome 1) with B-C (outcome 2) was refused as a full set with no
// shared arm. netmeta 3.7.0 (R 4.6.0, workS/r951.R, method.tau DL) on the first, per outcome, tau^2 = 0:
//   outcome 1: B 0.49905660 (SE 0.11655430), C 0.87452830 (0.15295825)
//   outcome 2: B 0.22315789 (SE 0.13764944), C 0.53877193 (0.14749368)
// (The second is outcome 1 as a 2-row shared-arm set, which netmeta does not take, so it is checked against
// the same rows given with both outcomes split into two studies' worth of rows: tau^2 = 0 there too.)
{
  const na = { yi: NaN, sei: NaN };
  const o = (y, s = 0.2) => ({ yi: y, sei: s });
  const r2 = (a, b, o1, o2) => ({ trtA: a, trtB: b, outcomes: [o1, o2] });
  const rest = [{ id: 'S2', contrasts: [r2('A', 'B', o(0.45), o(0.2))] }, { id: 'S3', contrasts: [r2('A', 'C', o(0.9), o(0.55))] },
    { id: 'S4', contrasts: [r2('B', 'C', o(0.35), o(0.32))] }, { id: 'S5', contrasts: [r2('A', 'B', o(0.55, 0.3), o(0.25, 0.3))] }];

  test('an outcome reported on different rows of a 3-arm study is fitted per outcome (netmeta accepts it)', () => {
    const f = M.fit([{ id: 'S1', contrasts: [r2('A', 'B', o(0.5), na), r2('B', 'C', na, o(0.3))] }, ...rest], ['A', 'B', 'C'], { K: 2 });
    assert.equal(f.ok, true, f.error);
    const R = [{ B: [0.49905660, 0.11655430], C: [0.87452830, 0.15295825] }, { B: [0.22315789, 0.13764944], C: [0.53877193, 0.14749368] }];
    for (let k = 0; k < 2; k++) for (const t of ['B', 'C']) {
      assert.ok(Math.abs(f.effects[k][t].estimate - R[k][t][0]) < 1e-7, k + t + ' ' + f.effects[k][t].estimate);
      assert.ok(Math.abs(f.effects[k][t].se - R[k][t][1]) < 1e-7, k + t + ' se ' + f.effects[k][t].se);
    }
  });

  test('a shared-arm set for one outcome and another row for the other outcome is accepted', () => {
    const f = M.fit([{ id: 'S1', contrasts: [r2('A', 'B', o(0.5), na), r2('A', 'C', o(0.85), na), r2('B', 'C', na, o(0.3))] }, ...rest], ['A', 'B', 'C'], { K: 2 });
    assert.equal(f.ok, true, f.error);
    // tau^2 = 0 on both outcomes, so the fit is the weighted least-squares one: the same as S1's rows given as two studies.
    const g = M.fit([{ id: 'S1a', contrasts: [r2('A', 'B', o(0.5), na), r2('A', 'C', o(0.85), na)] }, { id: 'S1b', contrasts: [r2('B', 'C', na, o(0.3))] }, ...rest], ['A', 'B', 'C'], { K: 2 });
    assert.equal(g.ok, true, g.error);
    for (let k = 0; k < 2; k++) for (const t of ['B', 'C']) {
      assert.ok(Math.abs(f.effects[k][t].estimate - g.effects[k][t].estimate) < 1e-12);
      assert.ok(Math.abs(f.effects[k][t].se - g.effects[k][t].se) < 1e-12);
    }
  });

  test('rows for one outcome that are neither a shared-arm set nor all pairs are still refused, naming the outcome', () => {
    const f = M.fit([{ id: 'S1', contrasts: [r2('A', 'B', o(0.5), o(0.2)), r2('A', 'C', o(0.85), na), r2('B', 'C', na, o(0.3))] }, ...rest], ['A', 'B', 'C'], { K: 2 });
    assert.equal(f.ok, false);
    assert.match(f.error, /S1/);
    assert.match(f.error, /outcome 2/);
  });

  test('rows of one study that do not share an arm get the general multi-arm covariance (A-B with B-C is -1/2)', () => {
    // With tau > 0 and a cross-outcome correlation, A-B (outcome 1) and B-C (outcome 2) in one study covary
    // as -rho tau1 tau2 / 2; the same rows written as B-A and B-C (sharing B) give +1/2 on the flipped row,
    // i.e. the same model. The two inputs must give the same fit.
    const het = [{ id: 'S2', contrasts: [r2('A', 'B', o(0.1), o(0.9))] }, { id: 'S3', contrasts: [r2('A', 'C', o(0.9), o(0.1))] },
      { id: 'S4', contrasts: [r2('B', 'C', o(1.1), o(-0.5))] }, { id: 'S5', contrasts: [r2('A', 'B', o(1.2), o(0.2))] },
      { id: 'S6', contrasts: [r2('A', 'C', o(0.2), o(1.3))] }, { id: 'S7', contrasts: [r2('B', 'C', o(-0.2), o(0.9))] }];
    const f = M.fit([{ id: 'S1', contrasts: [r2('A', 'B', o(0.5), na), r2('B', 'C', na, o(0.6))] }, ...het], ['A', 'B', 'C'], { K: 2 });
    const g = M.fit([{ id: 'S1', contrasts: [r2('B', 'A', o(-0.5), na), r2('B', 'C', na, o(0.6))] }, ...het], ['A', 'B', 'C'], { K: 2 });
    assert.equal(g.ok, true, g.error);
    assert.ok(g.taus[0] > 0 && g.taus[1] > 0);
    assert.equal(f.ok, true, f.error);
    for (let k = 0; k < 2; k++) for (const t of ['B', 'C']) {
      assert.ok(Math.abs(f.effects[k][t].estimate - g.effects[k][t].estimate) < 1e-10, k + t);
      assert.ok(Math.abs(f.effects[k][t].se - g.effects[k][t].se) < 1e-10, k + t + ' se');
    }
  });
}
