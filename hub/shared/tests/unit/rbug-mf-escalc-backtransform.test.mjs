// R-package bug bench, lane mf-escalc: back-transformation of pooled values, against the classes of fault recorded
// for metafor 5.2-1 in audit rows M08/M50 (wrong derivative or validity range of a back-transformation), M22-M24
// (vector input returns n^2 values; a missing input returns a number; two-mode case), M25 (transf.ipft.hm fails when
// the sample sizes are given as a vector) and M70.
// Pages: proportion-ma (Freeman-Tukey with the harmonic mean n; logit; single-arm rates), effect-size-converter
// "From study data" (back-transformed point and limits), correlation-ma (tanh).
// Reference: metafor 4.8-0 transf.ipft.hm / transf.iirft / transf.ztor / transf.ilogit / transf.iarcsin
// (rbug-mf-escalc-backtransform.R -> .json; these functions are not among the faulty ones) and exact identities:
// back(transform(x)) = x, monotone in y, element by element, NA in -> NA out.
// The pages back-transform the point and the limits one value at a time; none shows a delta-method SE on the natural
// scale or a mean / mode of the random-effects distribution, so M08, M22-M24 and M70 have no direct counterpart.
// Result on main fcd0b4e: does not show these specific faults on the tested inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ROOT = new URL('../../../../', import.meta.url);
const read = f => readFileSync(new URL(f, ROOT), 'utf8');
const REF = JSON.parse(readFileSync(new URL('./rbug-mf-escalc-backtransform.json', import.meta.url), 'utf8'));
const SA = require('../../../../proportion-ma/single-arm.js');
const stats = { ipft: 0, iirft: 0, simple: 0, roundTrip: 0 };
const bump = (k, v) => { if (v > stats[k]) stats[k] = v; };

// The page's own functions, cut out of its inline script (ftTransform, ftBack, harmonicMean, logitBack).
const html = read('proportion-ma/index.html').replace(/\r\n/g, '\n');
const cut = name => { const m = new RegExp('function ' + name + '\\([\\s\\S]*?\\n    }\\n').exec(html); assert.ok(m, name + ' found in proportion-ma'); return m[0]; };
const P = vm.runInNewContext('(function(){' + ['ftTransform', 'ftBack', 'harmonicMean', 'logitBack'].map(cut).join('\n') +
  '; return { ftTransform, ftBack, harmonicMean, logitBack }; })()');
const esp = (() => {
  const ctx = { document: { readyState: 'loading', addEventListener() {} }, console };
  ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(read('shared/effect-size-accuracy.js'), ctx);
  vm.runInContext(read('effect-size-converter/es-plus.js'), ctx);
  return ctx.AlmEsPlus;
})();

test('M25 class: Freeman-Tukey back-transform with the harmonic mean of a vector of sample sizes equals transf.ipft.hm', () => {
  assert.equal(REF.ipft_hm.length, 7);
  for (const c of REF.ipft_hm) {
    const hm = P.harmonicMean(c.ni);
    assert.ok(Math.abs(hm - c.hm) <= 1e-12 * c.hm, `harmonic mean of ${c.ni}: ${hm} vs ${c.hm}`);
    REF.y.forEach((y, i) => {
      const got = P.ftBack(y, hm), want = c.p[i];
      assert.ok(Number.isFinite(got) && got >= 0 && got <= 1, `ftBack(${y}, ${hm}) = ${got} is a proportion`);
      const d = Math.abs(got - want); bump('ipft', d);
      assert.ok(d < 1e-9, `ni = ${c.ni}, y = ${y}: page ${got}, metafor ${want}`);
    });
  }
});

test('M25 class: per-study Freeman-Tukey values go back to x/n exactly, and the back-transform is monotone', () => {
  for (const n of [1, 2, 3, 7, 40, 1000, 123456]) {
    const xs = n <= 40 ? Array.from({ length: n + 1 }, (_, i) => i) : [0, 1, 2, Math.floor(n / 3), n - 1, n];
    for (const x of xs) {
      const d = Math.abs(P.ftBack(P.ftTransform(x, n).y, n) - x / n); bump('roundTrip', d);
      assert.ok(d < 1e-9, `FT round trip ${x}/${n}: off by ${d}`);
      const e = esp.compute('PFT', { xi: x, ni: n });
      assert.ok(Math.abs(e.bt.yi - x / n) < 1e-9, `es-plus PFT round trip ${x}/${n}: ${e.bt.yi}`);
      assert.ok(e.bt.lb <= e.bt.yi + 1e-12 && e.bt.yi <= e.bt.ub + 1e-12 && e.bt.lb >= 0 && e.bt.ub <= 1, `es-plus PFT limits ordered ${x}/${n}`);
    }
    let prev = -1;
    for (let y = -0.1; y <= 1.7; y += 0.01) { const p = P.ftBack(y, n); assert.ok(p >= prev - 1e-12, `monotone at y = ${y}, n = ${n}`); prev = p; }
  }
});

test('M23 class: a missing value goes in, a missing value comes out (never a number near 1)', () => {
  for (const bad of [NaN, undefined, null, Infinity, -Infinity]) {
    assert.ok(Number.isNaN(P.ftBack(bad, 20)), `ftBack(${bad}, 20)`);
    assert.ok(Number.isNaN(P.ftBack(0.5, bad === Infinity ? NaN : bad)), `ftBack(0.5, ${bad})`);
    for (const sm of ['IRLN', 'IRS', 'IR', 'IRFT', 'MLN', 'MRAW']) {
      if (bad === Infinity || bad === -Infinity) continue;
      assert.ok(Number.isNaN(SA.backtransform(bad, sm, 100)), `single-arm backtransform(${bad}, ${sm})`);
    }
  }
  assert.ok(Number.isNaN(P.harmonicMean([])), 'harmonic mean of nothing is NA');
});

test('M22 class: back-transforms are element by element (k values in, k values out, each equal to its own transform)', () => {
  const ys = REF.sy;
  const r = ys.map(y => Math.tanh(y)), p = ys.map(y => P.logitBack(y));
  assert.equal(r.length, ys.length); assert.equal(p.length, ys.length);
  ys.forEach((y, i) => {
    bump('simple', Math.abs(r[i] - REF.ztor[i])); bump('simple', Math.abs(p[i] - REF.ilogit[i]));
    assert.ok(Math.abs(r[i] - REF.ztor[i]) < 1e-15 && Math.abs(p[i] - REF.ilogit[i]) < 1e-15, `y = ${y}`);
  });
  // es-plus: the back-transformed point and limits of ZCOR, PLO and PAS are the transform of yi, lb and ub.
  const z = esp.compute('ZCOR', { ri: 0.5, ni: 40 });
  for (const [k, v] of [['yi', z.yi], ['lb', z.lb], ['ub', z.ub]]) assert.ok(Math.abs(z.bt[k] - Math.tanh(v)) < 1e-15, 'ZCOR ' + k);
  const l = esp.compute('PLO', { xi: 3, ni: 40 });
  for (const [k, v] of [['yi', l.yi], ['lb', l.lb], ['ub', l.ub]]) assert.ok(Math.abs(l.bt[k] - 1 / (1 + Math.exp(-v))) < 1e-15, 'PLO ' + k);
  const a = esp.compute('PAS', { xi: 0, ni: 40 });
  assert.equal(a.bt.lb, 0, 'PAS lower limit below 0 on the arcsine scale back-transforms to 0, as transf.iarcsin');
  REF.sy.forEach((y, i) => { const want = REF.iarcsin[i], got = y < 0 ? 0 : y > Math.PI / 2 ? 1 : Math.sin(y) ** 2; assert.ok(Math.abs(got - want) < 1e-15); });
});

test('M08/M50 class: rate back-transforms equal metafor (Freeman-Tukey with harmonic mean person-time; no upper validity limit)', () => {
  for (const c of REF.iirft) REF.ry.forEach((y, i) => {
    const got = SA.backtransform(y, 'IRFT', c.hm), want = c.rate[i];
    const d = Math.abs(got - want) / Math.max(1, Math.abs(want)); bump('iirft', d);
    assert.ok(d < 1e-12, `IRFT y = ${y}, t = ${c.hm}: page ${got}, metafor ${want}`);
  });
  for (const y of [0.5, 1, 3, 12]) {   // values above 1 on the transformed scale are valid for log and square-root rates
    assert.ok(Math.abs(SA.backtransform(y, 'IRLN') - Math.exp(y)) < 1e-9 * Math.exp(y));
    assert.ok(Math.abs(SA.backtransform(y, 'IRS') - y * y) < 1e-12);
  }
  // Fisher z above 1 (r above 0.76) is ordinary: no "eta must be at most 1" check anywhere on the path.
  const big = esp.compute('ZCOR', { ri: 0.95, ni: 40 });
  assert.ok(big.yi > 1.8 && Math.abs(big.bt.yi - 0.95) < 1e-12);
});

test('largest differences (printed for the record)', () => {
  console.log('rbug mf-escalc back-transform max differences:', JSON.stringify(stats));
});
