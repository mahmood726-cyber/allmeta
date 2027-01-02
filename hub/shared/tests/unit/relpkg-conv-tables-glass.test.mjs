// Pins: effect-size-converter "From study data" (es-plus.js), analyse-my-data's reader (shared/analyse-my-data.js)
// and the NNT helpers of Pairwise Pro and IPD-Meta-Pro, against fault classes registered for the R packages esc,
// compute.es and effsize (related_packages_register.csv). Expected values are worked out here from the formulas
// named in each test, or from a seeded simulation. They pass on main: the pages do not show these specific faults
// on the tested inputs.
//   106 (esc)          a 2x2 table with a zero cell: 1/2 added and said so; no infinite SE
//   230 (compute.es)   0% or 100% events: a finite, stated value, not -Inf
//   95, 97 (esc)       a missing number refuses that study with a reason; the other rows are still analysed
//   130, 131 (effsize) Glass's delta with unequal SDs: the heteroscedastic variance (SMD1H) is close to the truth
//   232 (compute.es)   no effect gives NNT = infinity, not a huge negative number
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { esPlus, refused, near, exactJ, rng, rd } from './_relpkg-conv-helpers.mjs';
const require = createRequire(import.meta.url);
const Amd = require('../../../../shared/analyse-my-data.js');

test('row 106: zero cell 0/10 against 5/10: 1/2 is added to every cell and the result says so', () => {
  const E = esPlus(), v = { ai: 0, bi: 10, ci: 5, di: 5 };
  const or = E.compute('OR', v);
  near(or.yi, Math.log((0.5 * 5.5) / (10.5 * 5.5)), 1e-12);          // -3.0445
  near(or.vi, 1 / 0.5 + 1 / 10.5 + 1 / 5.5 + 1 / 5.5, 1e-12);
  assert.match(or.note, /1\/2 was added/);
  const rr = E.compute('RR', v);
  near(rr.yi, Math.log((0.5 / 11) / (5.5 / 11)), 1e-12); near(rr.vi, 1 / 0.5 - 1 / 11 + 1 / 5.5 - 1 / 11, 1e-12);
  assert.match(rr.note, /1\/2 was added/);
  for (const m of ['OR', 'RR', 'RD', 'PETO', 'OR2DN', 'OR2DL', 'PBIT']) {
    const o = E.compute(m, v);
    assert.ok(Number.isFinite(o.yi) && Number.isFinite(o.sei) && o.sei > 0, m);
  }
  // no zero cell: nothing is added
  const plain = E.compute('OR', { ai: 2, bi: 8, ci: 5, di: 5 });
  near(plain.yi, Math.log(0.25), 1e-12); near(plain.vi, 1 / 2 + 1 / 8 + 1 / 5 + 1 / 5, 1e-12); assert.equal(plain.note, '');
  // the table mirrored gives the estimate with the opposite sign and the same variance
  const mir = E.compute('OR', { ai: 5, bi: 5, ci: 0, di: 10 });
  near(mir.yi, -or.yi, 1e-12); near(mir.vi, or.vi, 1e-12);
});

test('row 230: 0 of 10 and 10 of 10 events give finite, mirrored logits with the correction stated', () => {
  const E = esPlus(), lo = E.compute('PLO', { xi: 0, ni: 10 }), hi = E.compute('PLO', { xi: 10, ni: 10 });
  near(lo.yi, Math.log(0.5 / 10.5), 1e-12); near(lo.vi, 1 / 0.5 + 1 / 10.5, 1e-12);
  near(hi.yi, -lo.yi, 1e-12); near(hi.vi, lo.vi, 1e-12);
  assert.match(lo.note, /1\/2 was added/); assert.match(hi.note, /1\/2 was added/);
  near(lo.bt.yi, 0.5 / 11, 1e-12);
  const ln = E.compute('PLN', { xi: 0, ni: 10 });
  near(ln.yi, Math.log(0.5 / 11), 1e-12); assert.ok(Number.isFinite(ln.sei));
});

test('row 95, 97: a missing or impossible number is refused with the name of the field', () => {
  const E = esPlus();
  assert.match(refused(() => E.compute('OR', { bi: 10, ci: 5, di: 5 })), /ai/);
  assert.match(refused(() => E.compute('OR', { ai: NaN, bi: 10, ci: 5, di: 5 })), /ai/);
  assert.match(refused(() => E.compute('OR', { ai: -1, bi: 10, ci: 5, di: 5 })), /negative/);
  assert.match(refused(() => E.compute('SMD', { m1i: 1, sd1i: 1, n1i: 10, m2i: 0, sd2i: 1 })), /n2i/);
  assert.ok(refused(() => E.compute('NOPE', { ai: 1, bi: 1, ci: 1, di: 1 })));
});

test('row 95: analyse-my-data leaves out an incomplete or impossible row, names it, and analyses the rest', () => {
  const t = Amd.parseTable('study,events1,n1,events0,n0\nA,0,10,5,10\nB,3,20,6,20\nC,,20,6,20\nD,25,20,6,20');
  const det = Amd.detect(t); assert.equal(det.type, 'binary');
  const fx = Amd.toEffects(t, det, {});
  assert.deepEqual(fx.studies.map(s => s.label), ['A', 'B']);
  assert.deepEqual(fx.dropped.map(s => s.label), ['C', 'D']);
  near(fx.studies[0].yi, Math.log(0.5 / 10.5), 1e-12);               // zero cell: 1/2 added (row 106)
  near(fx.studies[0].vi, 1 / 0.5 + 1 / 10.5 + 1 / 5.5 + 1 / 5.5, 1e-12);
  near(fx.studies[1].yi, Math.log((3 * 14) / (17 * 6)), 1e-12);
  const f = Amd.validate(t, det), codes = f.map(x => x.code);
  assert.ok(codes.includes('NON_NUMERIC') && codes.includes('EVENTS_GT_TOTAL') && codes.includes('ZERO_CELLS'));
  assert.deepEqual(f.find(x => x.code === 'NON_NUMERIC').rows, [3]);
  assert.deepEqual(f.find(x => x.code === 'EVENTS_GT_TOTAL').rows, [4]);
});

test('row 130, 131: Glass delta with unequal SDs: SMD1H variance is close to the simulated variance; the estimate uses the group 2 SD only', () => {
  const E = esPlus();
  const o = E.compute('SMD1H', { m1i: 13, sd1i: 6, n1i: 10, m2i: 10, sd2i: 1, n2i: 10 });
  near(o.yi, exactJ(9) * 3, 1e-10);                                   // (13 - 10) / 1, J with n2 - 1 = 9 df; the SD of group 1 plays no part
  // simulation: group 1 ~ N(2, 2^2), group 2 ~ N(0, 1), 40 per group; true delta = 2, SD ratio 2
  const R = rng(20261224), n = 40, reps = 20000, est = []; let vsum = 0;
  for (let k = 0; k < reps; k++) {
    let s1 = 0, q1 = 0, s2 = 0, q2 = 0;
    for (let i = 0; i < n; i++) { const a = 2 + 2 * R.n(), b = R.n(); s1 += a; q1 += a * a; s2 += b; q2 += b * b; }
    const m1 = s1 / n, m2 = s2 / n, sd1 = Math.sqrt((q1 - n * m1 * m1) / (n - 1)), sd2 = Math.sqrt((q2 - n * m2 * m2) / (n - 1));
    const r = E.compute('SMD1H', { m1i: m1, sd1i: sd1, n1i: n, m2i: m2, sd2i: sd2, n2i: n });
    est.push(r.yi); vsum += r.vi;
  }
  const mean = est.reduce((a, b) => a + b, 0) / reps, emp = est.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (reps - 1);
  // large-sample value: s1^2/(s2^2 n1) + 1/n2 + delta^2/(2 n2) = 4/40 + 1/40 + 4/80 = 0.175
  assert.ok(Math.abs(mean - 2) < 0.02, `mean estimate ${mean}`);
  assert.ok(emp > 0.16 && emp < 0.20, `simulated variance ${emp}`);
  assert.ok(Math.abs(vsum / reps - emp) / emp < 0.08, `mean SMD1H variance ${vsum / reps} against simulated ${emp}`);
});

// ---- NNT when there is no effect ----
function fnSrc(src, name) {
  const m = new RegExp('function\\s+' + name + '\\s*\\(').exec(src); assert.ok(m, name);
  let p = m.index + m[0].length - 1, d = 0;
  for (;; p++) { if (src[p] === '(') d++; else if (src[p] === ')') { d--; if (!d) break; } }
  let j = src.indexOf('{', p); d = 0;
  for (;; j++) { if (src[j] === '{') d++; else if (src[j] === '}') { d--; if (!d) break; } }
  return src.slice(m.index, j + 1);
}
test('row 232: a ratio of exactly 1 gives NNT = infinity in Pairwise Pro and IPD-Meta-Pro, never a huge signed number', () => {
  const pw = vm.createContext({ Math });
  vm.runInContext(fnSrc(rd('Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html'), 'calculateNNT'), pw);
  for (const type of ['RR', 'OR']) {
    const r = vm.runInContext(`calculateNNT(1, 0.2, "${type}")`, pw);
    assert.equal(r.NNT, Infinity); assert.equal(r.type, 'None'); assert.equal(r.ARR, 0);
  }
  // a real effect: RR 0.7 at 20% baseline: ARR 0.06, NNT 16.67, shown as 17
  const b = vm.runInContext('calculateNNT(0.7, 0.2, "RR")', pw);
  near(b.NNT_exact, 1 / 0.06, 1e-10); assert.equal(b.NNT, 17); assert.equal(b.type, 'NNT');
  const h = vm.runInContext('calculateNNT(1.5, 0.2, "RR")', pw);
  near(h.NNT_exact, 10, 1e-10); assert.equal(h.type, 'NNH');

  const ipd = vm.createContext({ Math });
  vm.runInContext(fnSrc(rd('IPD-Meta-Pro/ipd-meta-pro.html'), 'calculateNNT'), ipd);
  for (const type of ['RR', 'OR', 'RD']) assert.equal(vm.runInContext(`calculateNNT(0, "${type}", 0.2).NNT`, ipd), Infinity);
  near(vm.runInContext('calculateNNT(Math.log(0.7), "RR", 0.2).NNT', ipd), 1 / 0.06, 1e-10);
  // OR 0.5 at 20%: treated risk 0.1 / 0.9 = 0.1111, risk difference -0.0889, NNT 11.25
  near(vm.runInContext('calculateNNT(Math.log(0.5), "OR", 0.2).NNT', ipd), 1 / (0.2 - 0.1 / 0.9), 1e-10);
  assert.match(vm.runInContext('calculateNNT(Math.log(0.5), "OR", 0.2).type', ipd), /NNT/);
  assert.match(vm.runInContext('calculateNNT(Math.log(2), "OR", 0.2).type', ipd), /NNH/);
});
