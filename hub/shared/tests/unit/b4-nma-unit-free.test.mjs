// [B4] nma (shared/nma-multiarm-v1.js): the network fit must not depend on the outcome unit. Multiplying every
// estimate and SE by s multiplies TE, seTE, CI and PI bounds by s and tau2 by s^2, and leaves Q, I2, p-values and
// P-scores unchanged (GLS is equivariant: V -> s^2 V, W -> W / s^2). The R reference is netmeta 3.7.0
// (hub/shared/tests/r/nma-edge-parity-reference.json) rescaled by that identity. The engine refused every one of
// these networks as a "singular design (disconnected network?)" once SEs were about 3e-7 or 3e7, because its
// matrix inversion tested pivots against an absolute 1e-13.
import test from 'node:test';
import assert from 'node:assert/strict';
import NM from '../../../../shared/nma-multiarm-v1.js';
import { readOracle, appRows } from '../r/nma-edge-parity-helper.mjs';

const oracle = readOracle();
const TOL = 1e-6; // relative to max(1, |R value|) on R's own unit, the edge-parity tolerance
const scaled = (rows, s) => rows.map(r => ({ ...r, est: r.est * s, se: r.se * s }));

function compare(ref, a, s) {
  const bad = [];
  const put = (path, got, want) => {
    const d = Math.abs(got - want) / Math.max(1, Math.abs(want));
    if (!(d <= TOL)) bad.push(`${path}: app ${got}, R ${want}`);
  };
  const perm = ref.treatments.map(t => a.treatments.indexOf(t));
  for (const m of ['common', 'random']) for (const f of ['TE', 'seTE', 'lower', 'upper', 'pval']) {
    const unit = f === 'pval' ? 1 : s;
    for (let i = 0; i < perm.length; i++) for (let j = 0; j < perm.length; j++) {
      if (i !== j) put(`${m}.${f}.${i}${j}`, a[m][f][perm[i]][perm[j]] / unit, ref[m][f][i][j]);
    }
  }
  put('tau2', a.tau2 / (s * s), ref.tau2);
  for (const f of ['Q', 'pvalQ', 'I2']) put(f, a[f], ref[f]);
  for (const m of ['common', 'random']) ref.pscore.desirable[m].forEach((v, i) => put(`pscore.${m}.${i}`, a.pscore[m][perm[i]], v));
  const piR = ref.predict !== null && ref.predict.lower.flat().some(x => typeof x === 'number');
  if (piR !== (a.predict !== null)) bad.push(`prediction available: app ${a.predict !== null}, R ${piR}`);
  if (piR && a.predict) for (const f of ['lower', 'upper']) for (let i = 0; i < perm.length; i++) for (let j = 0; j < perm.length; j++) {
    if (i !== j) put(`predict.${f}.${i}${j}`, a.predict[f][perm[i]][perm[j]] / s, ref.predict[f][i][j]);
  }
  return bad;
}

for (const s of [1e-9, 1e-7, 1e-6, 1e7, 1e9]) {
  test(`nma engine at outcome unit x${s} matches netmeta rescaled, every edge-parity network`, () => {
    const failures = [];
    for (const c of oracle.cases) for (const ref of c.fits) {
      if (!ref.ok) continue;
      const a = NM.analyse(scaled(appRows(c), s), { randomCi: ref.ci });
      if (!a.ok) { failures.push(`${c.id}/${ref.ci}: refused: ${a.error}`); continue; }
      for (const b of compare(ref, a, s)) failures.push(`${c.id}/${ref.ci}: ${b}`);
    }
    assert.deepEqual(failures, []);
  });
}

test('control: at unit x1 the same comparison passes (the rescaling identity is the only change)', () => {
  for (const c of oracle.cases) for (const ref of c.fits) {
    if (!ref.ok) continue;
    assert.deepEqual(compare(ref, NM.analyse(appRows(c), { randomCi: ref.ci }), 1), [], c.id);
  }
});

test('control: a disconnected network is still refused at every unit', () => {
  for (const s of [1e-9, 1, 1e9]) {
    const rows = [{ study: '1', t1: 'A', t2: 'B', est: .1 * s, se: .2 * s }, { study: '2', t1: 'C', t2: 'D', est: .3 * s, se: .2 * s },
      { study: '3', t1: 'A', t2: 'B', est: .2 * s, se: .3 * s }];
    const a = NM.analyse(rows, {});
    assert.equal(a.ok, false, `unit x${s}`);
    assert.match(a.error, /singular|disconnected/i);
  }
});

test('REML and ML tau2 scale as s^2 (fit(), method option)', () => {
  const c = oracle.cases.find(c => c.id === 'pi_df2');
  for (const method of ['REML', 'ML']) {
    const base = NM.fit(appRows(c), { model: 're', method });
    assert.ok(base.ok, base.error);
    for (const s of [1e-9, 1e9]) {
      const f = NM.fit(scaled(appRows(c), s), { model: 're', method });
      assert.ok(f.ok, `${method} x${s}: ${f.error}`);
      assert.ok(Math.abs(f.tau2 / (s * s) - base.tau2) <= 1e-6 * Math.max(1e-6, base.tau2), `${method} x${s} tau2 ${f.tau2 / (s * s)} vs ${base.tau2}`);
      f.d.forEach((d, k) => assert.ok(Math.abs(d / s - base.d[k]) <= 1e-6 * Math.max(1, Math.abs(base.d[k])), `${method} x${s} d${k}`));
    }
  }
});
