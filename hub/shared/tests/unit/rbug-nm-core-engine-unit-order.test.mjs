// [R-package bug bench, lane nm-core] Network meta-analysis engines against the fault classes in the netmeta
// register (/r-package-bug-registers): results that change with the outcome unit (tiny or huge standard errors,
// register rows 1, 2), with the row order or the direction a contrast is written in (rows 27, 28, 103, 105), and a
// ranking direction that is not applied (row 25). Each engine below is fed six networks (rbug-nm-core-networks.json,
// netmeta 3.4-0) in six row/direction arrangements and in units from 1e-6 to 1e6.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import NM from '../../../../shared/nma-multiarm-v1.js';
import { R, IDS, rowsOf, scale, variants, twoArmOnly, rel, tracker, read } from './rbug-nm-core-lib.mjs';

const require = createRequire(import.meta.url);
const SCALES = [1e-6, 1e-3, 1, 1e3, 1e6];

test('nma engine: DL fit equals netmeta in every unit, row order and contrast direction', () => {
  const t = tracker();
  for (const id of IDS) {
    const ref = R[id].fits.find(f => f.method === 'DL'), T = ref.trts.length;
    const yscale = Math.max(...ref.TEc.flat().map(Math.abs)), v0 = Math.min(...R[id].data.seTE) ** 2;
    for (const [vn, rows0] of Object.entries(variants(rowsOf(id)))) for (const s of SCALES) {
      const tag = `${id}/${vn}/x${s}`;
      const a = NM.analyse(scale(rows0, s), { method: 'DL' });
      assert.ok(a.ok, `${tag} refused: ${a.error}`);
      const p = ref.trts.map(x => a.treatments.indexOf(x));
      // For this fixture the engine's matrix is the transpose of netmeta's (the engine reads a row as t2 - t1 and
      // indexes [i][j] as j minus i; netmeta reads treat1 - treat2 and indexes [i, j] as i minus j).
      for (let i = 0; i < T; i++) for (let j = 0; j < T; j++) if (i !== j) {
        t.bump('TE common', Math.abs(a.common.TE[p[i]][p[j]] / s - ref.TEc[j][i]) / yscale, tag);
        t.bump('SE common', rel(a.common.seTE[p[i]][p[j]] / s, ref.sec[j][i]), tag);
        t.bump('TE random', Math.abs(a.random.TE[p[i]][p[j]] / s - ref.TEr[j][i]) / yscale, tag);
        t.bump('SE random', rel(a.random.seTE[p[i]][p[j]] / s, ref.ser[j][i]), tag);
      }
      t.bump('tau2', Math.abs(a.tau2 / (s * s) - ref.tau2) / Math.max(ref.tau2, v0), tag);
      t.bump('Q', rel(a.Q, ref.Q, 1e-8), tag);
      if (ref.I2 != null && a.I2 != null) t.bump('I2', Math.abs(a.I2 - ref.I2), tag);
    }
  }
  assert.deepEqual(t.over({ 'TE common': 1e-8, 'SE common': 1e-7, 'TE random': 1e-8, 'SE random': 1e-7, tau2: 1e-9, Q: 1e-8, I2: 1e-10 }), []);
});

test('nma engine: REML and ML fits are unit-, order- and direction-free', () => {
  const t = tracker();
  for (const id of IDS) for (const method of ['REML', 'ML']) {
    const base = NM.analyse(rowsOf(id), { method });
    assert.ok(base.ok, `${id}/${method}: ${base.error}`);
    const v0 = Math.min(...R[id].data.seTE) ** 2, y0 = Math.max(...base.random.TE.flat().map(Math.abs));
    for (const [vn, rows0] of Object.entries(variants(rowsOf(id)))) for (const s of SCALES) {
      const tag = `${id}/${method}/${vn}/x${s}`, a = NM.analyse(scale(rows0, s), { method });
      assert.ok(a.ok, `${tag} refused: ${a.error}`);
      assert.deepEqual(a.treatments, base.treatments);
      t.bump('tau2', Math.abs(a.tau2 / (s * s) - base.tau2) / Math.max(base.tau2, v0), tag);
      a.random.TE.forEach((row, i) => row.forEach((v, j) => t.bump('TE random', Math.abs(v / s - base.random.TE[i][j]) / y0, tag)));
      a.pscore.random.forEach((v, i) => t.bump('P-score', Math.abs(v - base.pscore.random[i]), tag));
    }
  }
  assert.deepEqual(t.over({ tau2: 1e-5, 'TE random': 1e-5, 'P-score': 1e-5 }), []);
});

test('nma engine: REML tau on a synthetic multi-arm network agrees with the selected likelihood', () => {
  // Compare both likelihoods with independent R fits on the same synthetic data.
  const a = NM.analyse(rowsOf('simulated'), { method: 'REML' });
  assert.ok(a.ok && Number.isFinite(a.tau) && a.tau > 0);
  assert.ok(rel(a.tau2, R.simulated.exactREML) < 1e-5, `exact-covariance tau2 ${a.tau2} vs ${R.simulated.exactREML}`);
  const asNetmeta = NM.analyse(rowsOf('simulated'), { method: 'REML', likelihood: 'netmeta' });
  const ref = R.simulated.fits.find(f => f.method === 'REML');
  assert.ok(rel(asNetmeta.tau2, ref.tau2) < 1e-5, `netmeta-likelihood tau2 ${asNetmeta.tau2} vs ${ref.tau2}`);
});

test('nma engine: the ranking direction is applied, and the two directions are mirror images (row 25)', () => {
  const t = tracker();
  for (const id of IDS) {
    const ref = R[id].fits.find(f => f.method === 'DL');
    for (const s of SCALES) {
      const d = NM.analyse(scale(rowsOf(id), s), { smallValues: 'desirable' }), u = NM.analyse(scale(rowsOf(id), s), { smallValues: 'undesirable' });
      const p = ref.trts.map(x => d.treatments.indexOf(x));
      assert.equal(d.smallValues, 'desirable'); assert.equal(u.smallValues, 'undesirable');
      ref.trts.forEach((_, i) => {
        // this fixture is read as t2 - t1 while netmeta read it as treat1 - treat2, so the directions swap
        t.bump('desirable vs netmeta', Math.abs(d.pscore.common[p[i]] - ref.psc_und[i]), `${id}/x${s}`);
        t.bump('undesirable vs netmeta', Math.abs(u.pscore.random[p[i]] - ref.psr_des[i]), `${id}/x${s}`);
        t.bump('mirror', Math.abs(d.pscore.common[p[i]] + u.pscore.common[p[i]] - 1), `${id}/x${s}`);
      });
    }
  }
  assert.deepEqual(t.over({ 'desirable vs netmeta': 1e-9, 'undesirable vs netmeta': 1e-9, mirror: 1e-12 }), []);
});

test('multiplicative-nma: estimates, Q and the Paule-Mandel tau2 are unit-, order- and reference-free', () => {
  globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
  const M = require('../../../../shared/multiplicative-nma.js');
  const t = tracker();
  for (const id of ['senn', 'simulated', 'rd100k']) {
    const base0 = twoArmOnly(id), trts0 = [...new Set(base0.flatMap(r => [r.t1, r.t2]))].sort();
    const shape = rows => rows.map(r => ({ trtA: r.t2, trtB: r.t1, yi: r.est, sei: r.se }));
    const b = M.fit(shape(base0), trts0, {});
    assert.ok(b.ok, `${id}: ${b.error}`);
    const y0 = Math.max(...trts0.map(x => Math.abs(b.effects[x].estimate))), v0 = Math.min(...base0.map(r => r.se ** 2));
    for (const [vn, rows0] of Object.entries(variants(base0))) for (const s of SCALES) for (const rot of [0, 1, trts0.length - 1]) {
      const trts = trts0.slice(rot).concat(trts0.slice(0, rot)), tag = `${id}/${vn}/x${s}/ref=${trts[0]}`;
      const a = M.fit(shape(scale(rows0, s)), trts, {});
      assert.ok(a.ok, `${tag} refused: ${a.error}`);
      for (const x of trts) {
        const want = b.effects[x].estimate - b.effects[trts[0]].estimate;
        t.bump('estimate', Math.abs(a.effects[x].estimate / s - want) / y0, tag);
      }
      t.bump('Q', rel(a.Q, b.Q, 1e-9), tag);
      t.bump('tau2 PM', Math.abs(a.additive.tau2 / (s * s) - b.additive.tau2) / Math.max(b.additive.tau2, v0), tag);
      if (b.aicDiff != null) t.bump('AIC difference', Math.abs(a.aicDiff - b.aicDiff), tag);
      assert.equal(a.prefer, b.prefer, `${tag}: preferred model changed`);
    }
  }
  assert.deepEqual(t.over({ estimate: 1e-10, Q: 1e-10, 'tau2 PM': 1e-9, 'AIC difference': 1e-9 }), []);
});

test('component-nma multi-arm engine: component effects and tau2 are unit- and order-free (1e-12 to 1e12)', () => {
  const html = read('component-nma/index.html');
  const ctx = vm.createContext({ document: { getElementById: () => null } });
  vm.runInContext(html.slice(html.indexOf('    // Cycle 7.1'), html.indexOf('    function run()')), ctx);
  const stats = { isquared: ctx.isquared, chisqUpper: ctx.chisqUpper, normQuantile: ctx.normQuantile, pTwoSided: ctx.pTwoSided };
  const M = require('../../../../component-nma/cnma-multiarm.js');
  const textOf = rows => 'study | treat1 | treat2 | TE | seTE\n' + rows.map(r => [r.study, r.t1, r.t2, r.est, r.se].join(' | ')).join('\n');
  const get = g => { const o = {}; for (const m of ['common', 'random']) (g[m]?.components || []).forEach(c => { o[m + ':' + c.name] = c.est ?? c.TE ?? c.estimate; }); return o; };
  const t = tracker();
  for (const [id, inactive] of [['senn', 'plac'], ['simulated', 'A'], ['rd100k', 'A'], ['star', 'A'], ['k1tri', 'A']]) {
    const b = M.fit(textOf(rowsOf(id)), { inactive, stats }), B = get(b);
    assert.ok(Object.keys(B).length > 0, `${id}: no component estimates`);
    const v0 = Math.min(...R[id].data.seTE) ** 2, y0 = Math.max(...Object.values(B).map(Math.abs));
    const vs = variants(rowsOf(id));
    for (const vn of ['plain', 'shuffled', 'flipped']) for (const s of [1e-12, 1e-8, ...SCALES, 1e8, 1e12]) {
      const tag = `${id}/${vn}/x${s}`; let f;
      assert.doesNotThrow(() => { f = M.fit(textOf(scale(vs[vn], s)), { inactive, stats }); }, tag);
      const A = get(f);
      for (const k of Object.keys(B)) t.bump('component', Math.abs(A[k] / s - B[k]) / y0, tag + ' ' + k);
      const t2 = g => g.tau2 ?? g.random?.tau2;
      if (t2(b) != null) t.bump('tau2', Math.abs(t2(f) / (s * s) - t2(b)) / Math.max(t2(b), v0), tag);
    }
  }
  assert.deepEqual(t.over({ component: 1e-9, tau2: 1e-9 }), []);
});
