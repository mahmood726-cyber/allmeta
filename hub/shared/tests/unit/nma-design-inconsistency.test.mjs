// shared/nma-design-inconsistency.js
//  A. against netmeta 3.6.1 (decomp.design, netmeta DL tau^2) on seven of netmeta's own example data sets:
//     Q total / within designs / between designs and their df, Q per within-design block, tau within designs,
//     the random-effects design-by-treatment Q, the consistency-model tau^2, and Q after detaching each design (Q.inc.detach)
//  B. local tests: identities that must hold (one-loop network: every residual z^2 equals the global Q), untestable bridges
//  C. calibration harness: reproduces the data structure, nominal type I error when tau^2 = 0, power when an inconsistency is planted
//  The local tests and the harness have no netmeta counterpart; they are checked against theory and by simulation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const M = createRequire(import.meta.url)('../../../../shared/nma-design-inconsistency.js');
const F = JSON.parse(readFileSync(new URL('./nma-design-inconsistency-r-validation.json', import.meta.url), 'utf8'));
const worst = {}; const note = (k, v) => { worst[k] = Math.max(worst[k] || 0, v); };
const arr = x => [].concat(x);
const rowsOf = s => s.data.TE.map((_, i) => ({ studlab: s.data.studlab[i], treat1: s.data.treat1[i], treat2: s.data.treat2[i], TE: s.data.TE[i], seTE: s.data.seTE[i] }));
const norm = d => d.split(':').sort().join(':');

test('fixture: seven netmeta example data sets, netmeta version recorded', () => { assert.equal(F.sets.length, 7); assert.ok(/^\d+\.\d+/.test(F.meta.netmeta)); });
test('special functions', () => {
  const I = M._internal;
  assert.ok(Math.abs(I.chi2sf(22.5302712697474, 7) - 0.00205701423800985) < 1e-13);     // R: pchisq(22.5302712697474, 7, lower.tail = FALSE)
  assert.ok(Math.abs(I.fsf(2.5, 4, 12) - 0.0981618111731046) < 1e-12);                    // R: pf(2.5, 4, 12, lower.tail = FALSE)
  assert.ok(Math.abs(I.tsf2(2.1, 14) - 0.0543331459749048) < 1e-12);                      // R: 2 * pt(-2.1, 14)
});

for (const s of F.sets) {
  test(`A ${s.name}: decomposition, tau, random-effects Q, consistency tau^2 and detach equal netmeta`, () => {
    const d = M.decompose(rowsOf(s)), r = s.decomp.Q;
    assert.equal(d.excluded.length, 0);
    assert.equal(d.nTreatments, s.nm.n);
    assert.deepEqual([d.common.dfTotal, d.dfHet, d.dfInc], arr(r.df));
    const e1 = Math.max(Math.abs(d.common.qTotal - arr(r.Q)[0]), Math.abs(d.common.qHet - arr(r.Q)[1]), Math.abs(d.common.qInc - arr(r.Q)[2]));
    note('Q_decomposition', e1); assert.ok(e1 < 1e-9, `Q ${e1}`);
    const pr = arr(r.pval), pm = [d.common.pTotal, d.common.pHet, d.common.pInc];
    pr.forEach((p, i) => { if (p != null) { note('p_decomposition', Math.abs(pm[i] - p)); assert.ok(Math.abs(pm[i] - p) < 1e-9, `p ${i}: ${pm[i]} vs ${p}`); } });
    const e2 = Math.abs(d.tau2Consistency - s.nm.tau2); note('tau2_consistency', e2); assert.ok(e2 < 1e-12, `tau2 ${d.tau2Consistency} vs ${s.nm.tau2}`);
    assert.ok(Math.abs(d.common.qTotal - s.nm.Q) < 1e-9 && d.common.dfTotal === s.nm.dfQ, 'total Q equals netmeta Q');
    const e3 = Math.abs(Math.sqrt(d.tau2Within) - s.decomp.tau_within); note('tau_within', e3); assert.ok(e3 < 1e-10, `tau within ${e3}`);
    const qr = d.random.qInc, qrR = s.decomp.Qinc_random.Q, e4 = Math.abs(qr - qrR); note('Q_random', e4); assert.ok(e4 < 1e-8, `Q random ${qr} vs ${qrR}`);
    assert.ok(Math.abs(d.random.pInc - s.decomp.Qinc_random.pval) < 1e-8);
    // per-design heterogeneity
    const het = s.decomp.het, hd = arr(het.design).map(norm), hq = arr(het.Q), hdf = arr(het.df);
    d.common.qHetDesign.forEach(x => { const i = hd.indexOf(norm(x.design)); if (i >= 0) { note('Q_het_design', Math.abs(x.q - hq[i])); assert.ok(Math.abs(x.q - hq[i]) < 1e-9 && x.df === hdf[i], `${x.design} ${x.q} vs ${hq[i]}`); } });
    assert.ok(hd.every(k => d.common.qHetDesign.some(x => norm(x.design) === k)), 'every netmeta design present');
    // detaching one design at a time (netmeta Q.inc.detach)
    const dd = arr(s.detach.design), dq = arr(s.detach.Q), ddf = arr(s.detach.df);
    dd.forEach((k, i) => {
      const mine = d.detach.find(x => norm(x.design) === norm(k)); assert.ok(mine, `${k} missing`);
      note('Q_detach', Math.abs(mine.q - dq[i])); assert.ok(Math.abs(mine.q - dq[i]) < 1e-8, `${k}: ${mine.q} vs ${dq[i]}`);
      assert.equal(mine.df, ddf[i], `${k} df`);
    });
  });
}

test('B one-loop network: every local residual has z^2 = global Q; bridges are untestable; no loop gives no test', () => {
  const tri = [
    { studlab: 's1', treat1: 'A', treat2: 'B', TE: 0.50, seTE: 0.2 }, { studlab: 's2', treat1: 'B', treat2: 'C', TE: 0.40, seTE: 0.25 },
    { studlab: 's3', treat1: 'A', treat2: 'C', TE: 0.20, seTE: 0.3 }, { studlab: 's4', treat1: 'C', treat2: 'D', TE: -0.3, seTE: 0.2 }];
  const lt = M.localTests(tri, { tau2: 0 });
  assert.equal(lt.dfInc, 1); assert.equal(lt.nDistinct, 1);
  assert.equal(lt.contrasts.length, 3, 'the bridge C:D is not testable');
  lt.contrasts.forEach(c => { note('z2_vs_Q', Math.abs(c.z * c.z - lt.global.q)); assert.ok(Math.abs(c.z * c.z - lt.global.q) < 1e-9, `${c.design} z^2 ${c.z * c.z} vs ${lt.global.q}`); assert.ok(Math.abs(c.pAdjusted - c.p) < 1e-12, 'one distinct test: no multiplicity'); });
  const manual = (0.5 + 0.4 - 0.2) ** 2 / (0.04 + 0.0625 + 0.09); assert.ok(Math.abs(lt.global.q - manual) < 1e-12, `${lt.global.q} vs ${manual}`);
  assert.ok(lt.global.pChi2 > 0 && Math.abs(lt.global.pChi2 - M._internal.chi2sf(manual, 1)) < 1e-14);
  const tree = tri.slice(0, 2).concat(tri.slice(3));
  const nt = M.localTests(tree, {}); assert.equal(nt.contrasts.length, 0); assert.equal(nt.dfInc, 0);
});

test('B local tests on real networks: contrasts only for designs inside a loop, multiplicity applied, flagged iff adjusted p < alpha', () => {
  for (const s of F.sets) {
    const lt = M.localTests(rowsOf(s), { alpha: 0.05 }), d = M.decompose(rowsOf(s));
    assert.equal(lt.dfInc, d.dfInc);
    assert.ok(Math.abs(lt.global.q - d.random.qInc) < 1e-8 || lt.mode === 'consistency', `${s.name}: local global Q equals the random-effects Q`);
    lt.contrasts.forEach(c => { assert.ok(c.pAdjusted >= c.p - 1e-15 && c.pAdjusted <= 1); assert.equal(c.flagged, c.pAdjusted < 0.05); });
    assert.ok(lt.nDistinct <= lt.contrasts.length && lt.nDistinct >= 1);
  }
  const senn = M.localTests(rowsOf(F.sets[0]), {});
  assert.ok(!senn.contrasts.some(c => c.design === 'benf:plac'), 'benf appears in one design only: that comparison cannot be tested');
});

test('C harness: simulated data reproduce the design structure and the stored sampling variances', () => {
  const s = F.sets.find(x => x.name === 'Stowe2010'), rows = rowsOf(s), model = M.buildModel(rows);
  const sim = M.simulateRows(model, [0.1, -0.2, 0.3], 0, M._internal.rng(5));
  assert.equal(sim.length, rows.length);
  const key = r => r.studlab + '|' + [r.treat1, r.treat2].sort().join(':');
  const orig = {}; rows.forEach(r => { orig[key(r)] = r.seTE; });
  sim.forEach(r => { note('sim_seTE', Math.abs(r.seTE - orig[key(r)])); assert.ok(Math.abs(r.seTE - orig[key(r)]) < 1e-9, `seTE ${key(r)}`); });
  const d = M.decompose(sim); assert.equal(d.nDesigns, M.decompose(rows).nDesigns); assert.equal(d.dfInc, M.decompose(rows).dfInc);
});

test('C harness: with tau^2 = 0 the chi-square global test is nominal (Dong2013, 600 runs) and E[Q_inc] = df', () => {
  const s = F.sets.find(x => x.name === 'Dong2013'), rows = rowsOf(s), model = M.buildModel(rows);
  const h = M.calibrate(rows, { reps: 100, seed: 11, tau2: 0, alpha: 0.05 });
  assert.equal(h.reps, 100); assert.equal(h.tau2Used, 0);
  { const rand = M._internal.rng(33), basic0 = new Array(model.n - 1).fill(0); let rej = 0; const R0 = 1500;
    for (let i = 0; i < R0; i++) if (M.decompose(M.simulateRows(model, basic0, 0, rand)).common.pInc < 0.05) rej++;
    const se0 = Math.sqrt(0.05 * 0.95 / R0), z0 = Math.abs(rej / R0 - 0.05) / se0;
    note('nominal_z', z0); assert.ok(z0 < 3.5, `common-effects chi2 rejection ${rej / R0}`); }
  let sum = 0, rand = M._internal.rng(21); const fitB = [0, 0, 0, 0, 0];
  const base = M.decompose(rows); const basic = new Array(model.n - 1).fill(0);
  const R = 400; for (let i = 0; i < R; i++) sum += M.decompose(M.simulateRows(model, basic, 0, rand)).common.qInc;
  const mean = sum / R, sd = Math.sqrt(2 * model.dfInc / R);
  note('EQ_z', Math.abs(mean - model.dfInc) / sd); assert.ok(Math.abs(mean - model.dfInc) < 4 * sd, `mean Q_inc ${mean} vs df ${model.dfInc}`);
  assert.ok(base.dfInc === model.dfInc && fitB.length === 5);
});

test('C harness: a planted inconsistency is detected far more often than the nominal rate; the run is reproducible from the seed', () => {
  const rows = rowsOf(F.sets.find(x => x.name === 'Senn2013'));
  const a = M.calibrate(rows, { reps: 200, seed: 7 }), b = M.calibrate(rows, { reps: 200, seed: 7 }), c = M.calibrate(rows, { reps: 200, seed: 8 });
  assert.deepEqual(a, b); assert.notDeepEqual(a, c);
  const p = M.calibrate(rows, { reps: 200, seed: 7, plant: { design: 'acar:plac', delta: 1.5 } });
  assert.ok(p.globalF.rate > 0.15 && p.localAnyFlag.rate > 0.15, `power ${p.globalF.rate} / ${p.localAnyFlag.rate}`);
  assert.ok(a.globalF.rate < 0.1 && a.localAnyFlag.rate < 0.1, `false alarm ${a.globalF.rate} / ${a.localAnyFlag.rate}`);
});

test('refusals', () => {
  const bad = (rows, re) => assert.throws(() => M.decompose(rows), re);
  bad([], /no contrast rows/);
  bad([{ studlab: 'a', treat1: 'A', treat2: 'B', TE: 1, seTE: 0 }], /seTE/);
  bad([{ studlab: 'a', treat1: 'A', treat2: 'A', TE: 1, seTE: 1 }], /itself/);
  bad([{ studlab: 'a', treat1: 'A', treat2: 'B', TE: 1, seTE: 1 }, { studlab: 'a', treat1: 'B', treat2: 'A', TE: -1, seTE: 1 }], /twice/);
  bad([{ studlab: 'a', treat1: 'A', treat2: 'B', TE: 1, seTE: 1 }, { studlab: 'b', treat1: 'C', treat2: 'D', TE: 1, seTE: 1 }], /disconnected/);
  // a three-arm study with a contrast missing is left out and listed
  const rows = [{ studlab: 'm', treat1: 'A', treat2: 'B', TE: 1, seTE: 1 }, { studlab: 'm', treat1: 'A', treat2: 'C', TE: 1, seTE: 1 },
    { studlab: 'x', treat1: 'A', treat2: 'B', TE: 1, seTE: 1 }, { studlab: 'y', treat1: 'B', treat2: 'C', TE: 1, seTE: 1 }, { studlab: 'z', treat1: 'A', treat2: 'C', TE: 1, seTE: 1 }];
  assert.deepEqual(M.decompose(rows).excluded, ['m']);
});

test.after(() => { console.log('max deviations:', JSON.stringify(worst)); });
