// [B4] nma-inconsistency: scale-relative pivot. The page's matrix inversion (invert() in
// nma-inconsistency/index.html) refused any pivot below an ABSOLUTE 1e-14. The matrices it inverts are
// in weight units, 1 / (effect units)^2, so the same network with effects and SEs multiplied by 1e8 was
// refused as "Network fit is singular or numerically invalid." (fixed effect too). Runs the page's own
// engine in node:vm (nma-inconsistency/tests/numerics-harness.mjs) and compares with netmeta
// (tests/fixtures/b4-nma-inconsistency-pivot-reference.R -> .json).
//  (1) every model (FE, DL, PM) at x1, x1e4, x1e8 is accepted, for a two-arm network and for a network
//      with a three-arm study: tau2 scales by the factor squared, estimates and SEs by the factor, and
//      z, p and Q are unchanged (1e-9 relative);
//  (2) FE and DL at every factor match netmeta at x1 under the exact unit transformation;
//  (3) a genuinely singular design is still refused at every factor: a disconnected network by the page,
//      the network fit itself (fitNMA bypassing the input gate), and a singular matrix by invert().
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { harness } from '../../../../nma-inconsistency/tests/numerics-harness.mjs';

const root = new URL('../../../../', import.meta.url);
const ref = JSON.parse(readFileSync(new URL('tests/fixtures/b4-nma-inconsistency-pivot-reference.json', root), 'utf8'));
const SCALES = [1, 1e4, 1e8];
const NETWORKS = ['two', 'multi'];
const TOL = 1e-9;
// netmeta parity tolerance: as the existing validation (1e-9 relative to max(1, |R|); multi-arm 1e-6).
const RTOL = { two: 1e-9, multi: 1e-6 };

const text = (net, s) => ref.networks[net].map(r => [r.A, r.B, r.te * s, r.se * s, r.study].join(',')).join('\n');
const refCase = (net, scale, model) => ref.cases.find(c => c.network_name === net && c.scale === scale && c.model === model);

function load(net, model, scale) {
  const { c, elements } = harness();
  elements.get('f-model').value = model;
  c.__almIncoLoad(text(net, scale));
  return { c, r: c._almLastInco() };
}
// Unit-transformed comparison: a / s against b, relative to |b| (floor 0.01 for values that are ~0).
const sameScaled = (a, b, s, what) => assert.ok(Number.isFinite(a) && Math.abs(a / s - b) <= TOL * Math.max(Math.abs(b), 0.01),
  `${what}: page ${a} / ${s} = ${a / s}, x1 ${b}`);
const sameRel = (a, b, what) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= TOL * Math.max(Math.abs(b), 1e-12),
  `${what}: ${a} versus x1 ${b}`);
const nearR = (a, b, tol, what) => assert.ok(Number.isFinite(a) && Math.abs(a - b) / Math.max(1, Math.abs(b)) <= tol,
  `${what}: page ${a}, netmeta ${b}`);
const nearP = (a, b, what) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= 1e-9, `${what}: page ${a}, netmeta ${b}`);
const refused = r => r && r.status === 'refused';

// ---------------------------------------------------------------- (1) scale invariance
for (const net of NETWORKS) for (const model of ['FE', 'DL', 'PM']) {
  test(`(1) ${net} ${model}: x1e4 and x1e8 are accepted and scale exactly with the units`, () => {
    const r0 = load(net, model, 1).r;
    assert.ok(!refused(r0), `${net} ${model} x1 refused: ${r0 && r0.reason}`);
    for (const s of SCALES.slice(1)) {
      const r = load(net, model, s).r, w = `${net} ${model} x${s}`;
      assert.ok(!refused(r), `${w} refused: ${r && r.reason}`);
      sameScaled(r.tau2, r0.tau2, s * s, `${w} tau2 / s^2`);
      sameRel(r.dbt.Q, r0.dbt.Q, `${w} global Q`); assert.equal(r.dbt.df, r0.dbt.df, `${w} global df`);
      sameRel(r.dbt.p, r0.dbt.p, `${w} global p`);
      for (const [t, v] of Object.entries(r0.estimatesRandom)) if (v.se > 0) {
        sameScaled(r.estimatesRandom[t].est, v.est, s, `${w} network estimate ${t}`);
        sameScaled(r.estimatesRandom[t].se, v.se, s, `${w} network SE ${t}`);
      }
      assert.ok(r0.nodeSplit.length > 0, `${net} ${model} x1 has node-splits`);
      assert.equal(r.nodeSplit.length, r0.nodeSplit.length, `${w} number of node-splits`);
      for (const s0 of r0.nodeSplit) {
        const m = r.nodeSplit.filter(x => x.comparison === s0.comparison);
        assert.equal(m.length, 1, `${w} one row for ${s0.comparison}`);
        const x = m[0], ww = `${w} ${s0.comparison}`;
        sameScaled(x.direct.mean, s0.direct.mean, s, ww + ' direct'); sameScaled(x.direct.se, s0.direct.se, s, ww + ' direct SE');
        sameScaled(x.indirect.mean, s0.indirect.mean, s, ww + ' indirect'); sameScaled(x.indirect.se, s0.indirect.se, s, ww + ' indirect SE');
        sameScaled(x.diff, s0.diff, s, ww + ' difference'); sameScaled(x.seDiff, s0.seDiff, s, ww + ' difference SE');
        sameRel(x.z, s0.z, ww + ' z'); sameRel(x.p, s0.p, ww + ' p');
      }
    }
  });
}

// ---------------------------------------------------------------- (2) netmeta
for (const net of NETWORKS) for (const model of ['FE', 'DL']) for (const s of SCALES) {
  test(`(2) ${net} ${model} x${s}: matches netmeta at x1 under the unit transformation`, () => {
    const R = refCase(net, 1, model), tol = RTOL[net], w = `${net} ${model} x${s}`;
    assert.equal(R.status, 'ok', `netmeta x1 reference: ${R.error}`);
    const r = load(net, model, s).r;
    assert.ok(!refused(r), `${w} refused: ${r && r.reason}`);
    nearR(r.tau2 / (s * s), R.tau2, tol, `${w} tau2 / s^2`);
    nearR(r.dbt.Q, R.global.Q, tol, `${w} global Q`); assert.equal(r.dbt.df, R.global.df, `${w} global df`);
    nearP(r.dbt.p, R.global.p, `${w} global p`);
    const est = model === 'FE' ? r.estimates : r.estimatesRandom;
    for (const [t, v] of Object.entries(R.network)) {
      nearR(est[t].est / s, v.est, tol, `${w} network estimate ${t}`); nearR(est[t].se / s, v.se, tol, `${w} network SE ${t}`);
    }
    assert.ok(R.splits.length > 0, 'netmeta reference has node-splits');
    assert.equal(r.nodeSplit.length, R.splits.length, `${w} number of node-splits`);
    for (const x of R.splits) {
      const m = r.nodeSplit.filter(y => y.comparison === x.label);
      assert.equal(m.length, 1, `${w} one row for ${x.label}`);
      const p = m[0], ww = `${w} ${x.label}`;
      nearR(p.direct.mean / s, x.direct, tol, ww + ' direct'); nearR(p.direct.se / s, x.direct_se, tol, ww + ' direct SE');
      nearR(p.indirect.mean / s, x.indirect, tol, ww + ' indirect'); nearR(p.indirect.se / s, x.indirect_se, tol, ww + ' indirect SE');
      nearR(p.diff / s, x.diff, tol, ww + ' difference'); nearR(p.seDiff / s, x.diff_se, tol, ww + ' difference SE');
      nearR(p.z, x.z, tol, ww + ' z'); nearP(p.p, x.p, ww + ' p');
    }
  });
}

// ---------------------------------------------------------------- (3) singular designs stay refused
const DISCONNECTED = {
  two: 'A,B,0.3,0.12,s1\nB,C,0.2,0.13,s2\nA,C,0.6,0.17,s3\nD,E,0.1,0.11,s4\nE,F,0.4,0.19,s5\nD,F,0.45,0.23,s6',
  multi: 'A,B,0.3,0.12,m1\nA,C,0.5,0.13,m1\nB,C,0.2,0.14,m1\nA,B,0.25,0.15,s2\nD,E,0.1,0.11,s3\nE,F,0.4,0.19,s4\nD,F,0.45,0.23,s5',
};
const scaleText = (t, s) => t.split('\n').map(l => { const p = l.split(','); return [p[0], p[1], Number(p[2]) * s, Number(p[3]) * s, p[4]].join(','); }).join('\n');
for (const net of NETWORKS) {
  test(`(3) ${net}: a disconnected network is refused at every factor, by the page and by the network fit itself`, () => {
    for (const s of [...SCALES, 1e-8]) for (const model of ['FE', 'DL', 'PM']) {
      const { c, elements } = harness();
      elements.get('f-model').value = model;
      c.__almIncoLoad(scaleText(DISCONNECTED[net], s));
      const r = c._almLastInco();
      assert.ok(refused(r), `${net} ${model} x${s}: disconnected network must be refused, got ${JSON.stringify(r && r.status)}`);
      assert.equal(r.reason, 'The treatment network is disconnected.');
      // The input gate is not the only guard: the fit must not return numbers for a singular design.
      const rows = c.parse(scaleText(DISCONNECTED[net], s));
      assert.throws(() => c.fitNMA(rows, null, 0), `${net} x${s}: fitNMA must refuse a disconnected design`);
    }
  });
}
test('(3) invert(): singular matrices are refused and well-conditioned ones inverted, at every scale', () => {
  const { c } = harness();
  for (const s of [1, 1e-8, 1e-16, 1e8]) {
    const w = s / 0.0169, v = s / 0.0361;
    // Laplacian of a two-component weight graph (rank 2 of 3) and an exactly rank-1 matrix.
    assert.throws(() => c.invert([[w, -w, 0], [-w, w, 0], [0, 0, v]]), /singular/, `x${s}: disconnected Laplacian block`);
    assert.throws(() => c.invert([[w + v, -w, -v], [-w, w, 0], [-v, 0, v]]), /singular/, `x${s}: full Laplacian (no reference)`);
    assert.throws(() => c.invert([[w, 2 * w], [3 * w, 6 * w]]), /singular/, `x${s}: rank-1 matrix`);
    // Reference-reduced Laplacian of a triangle: well conditioned at any scale.
    const M = [[w + v, -v], [-v, v + w]], inv = c.invert(M);
    const det = (w + v) * (v + w) - v * v;
    const exact = [[(v + w) / det, v / det], [v / det, (w + v) / det]];
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++)
      assert.ok(Math.abs(inv[i][j] - exact[i][j]) <= 1e-12 * Math.abs(exact[i][j]), `x${s}: inverse [${i}][${j}] ${inv[i][j]} versus ${exact[i][j]}`);
  }
});
