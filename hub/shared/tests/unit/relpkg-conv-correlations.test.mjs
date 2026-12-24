// Pins: correlation conversions in effect-size-converter (correlation panel and "From study data") and in
// correlation-ma's "from t, F or d" box, against fault classes registered for the R packages esc and compute.es
// (related_packages_register.csv). Expected values are worked out here from the formulas named in each test.
// They pass on main: the pages do not show these specific faults on the tested inputs.
//   86, 87 (esc)        the SE given for r is the SE of r, not Fisher's z's 1/sqrt(n - 3)
//   89 (esc)            d or t to r uses both group sizes
//   93 (esc), 224 (compute.es)   the sign survives d-to-r and t-to-r
//   99, 100 (esc)       phi = 0 has a finite SE (1/sqrt(n)), not NaN
//   227 (compute.es)    inside effect-size-converter one study gives one r, whether entered as means, t or d
//   234 (compute.es)    a misspelt option is refused with a readable reason
//   225 (compute.es)    converted values are not cut to 2 decimals
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { corr, esPlus, refused, near } from './_relpkg-conv-helpers.mjs';
const require = createRequire(import.meta.url);
const Conv = require('../../../../correlation-ma/conv-core.js');

test('row 86: r = 0.78 from 68 people: SE of r is (1 - r^2)/sqrt(n - 1) = 0.0478; 0.124 belongs to Fisher z only', () => {
  const E = esPlus(), r = E.compute('COR', { ri: 0.78, ni: 68 }), z = E.compute('ZCOR', { ri: 0.78, ni: 68 });
  near(r.yi, 0.78); near(r.sei, (1 - 0.78 * 0.78) / Math.sqrt(67), 1e-12);
  near(r.sei, 0.047841, 1e-5);
  near(z.yi, Math.atanh(0.78), 1e-12); near(z.sei, 1 / Math.sqrt(65), 1e-12);
  near(z.sei, 0.124035, 1e-5);
  assert.ok(Math.abs(r.sei - z.sei) > 0.07, 'two different standard errors');
  // each interval is on its own scale; the z interval back-transformed stays inside (-1, 1)
  near(r.lb, 0.78 - 1.959963984540054 * r.sei, 1e-12);
  assert.ok(Math.tanh(z.ub) < 1 && Math.tanh(z.lb) > 0.6);
});

test('row 87, 224: t = -3 with 10 and 10: r = t / sqrt(t^2 + df) = -0.577, SE by the delta method (0.142), not 1/sqrt(n - 3) = 0.243', () => {
  const C = corr(), rpb = C.compute('RPB', { ti: -3, n1i: 10, n2i: 10 }, { source: 't' });
  near(rpb.yi, -3 / Math.sqrt(9 + 18), 1e-12);
  // delta method: r = d / sqrt(d^2 + h), h = m/n1 + m/n2, so dr/dd = h / (d^2 + h)^(3/2); Var(d) = 1/n1 + 1/n2 + d^2 / (2 N)
  const d = -3 * Math.sqrt(2 / 10), h = 18 / 10 + 18 / 10, vd = 0.2 + d * d / 40, slope = h / Math.pow(d * d + h, 1.5);
  near(rpb.vi, slope * slope * vd, 1e-12);
  near(rpb.sei, 0.142002, 1e-5);
  assert.ok(Math.abs(rpb.sei - 1 / Math.sqrt(17)) > 0.09);
  // the z-transformed measure carries the z-scale SE: SE(r) / (1 - r^2)
  const z = C.compute('ZPB', { ti: -3, n1i: 10, n2i: 10 }, { source: 't' });
  near(z.yi, Math.atanh(rpb.yi), 1e-12); near(z.sei, rpb.sei / (1 - rpb.yi * rpb.yi), 1e-12);
  // mirror
  const up = C.compute('RPB', { ti: 3, n1i: 10, n2i: 10 }, { source: 't' });
  near(up.yi, -rpb.yi, 1e-15); near(up.vi, rpb.vi, 1e-15); near(up.lb, -rpb.ub, 1e-15);
});

test('row 89, 93: d = -0.8 with groups of 20 and 100: r = -0.288 (the equal-groups shortcut gives 0.371 and loses the sign)', () => {
  const C = corr(), r = C.compute('RPB', { dsmd: -0.8, n1i: 20, n2i: 100 }, { source: 'd' });
  const h = 118 / 20 + 118 / 100;                       // 7.08
  near(r.yi, -0.8 / Math.sqrt(0.64 + h), 1e-12);
  near(r.yi, -0.287926, 1e-5);
  assert.ok(Math.abs(Math.abs(r.yi) - 0.8 / Math.sqrt(0.64 + 4)) > 0.08);
  // swapping the group sizes changes nothing; reversing the sign of d reverses r
  near(C.compute('RPB', { dsmd: -0.8, n1i: 100, n2i: 20 }, { source: 'd' }).yi, r.yi, 1e-15);
  near(C.compute('RPB', { dsmd: 0.8, n1i: 20, n2i: 100 }, { source: 'd' }).yi, -r.yi, 1e-15);
});

test('row 227: one study entered as means, as t or as d gives the same point-biserial r and SE', () => {
  const C = corr();
  // means 13 and 10, SDs 4 and 5, n 12 and 18: pooled SD, d and t by hand
  const sp = Math.sqrt((11 * 16 + 17 * 25) / 28), d = 3 / sp, t = d / Math.sqrt(1 / 12 + 1 / 18);
  const a = C.compute('RPB', { m1i: 13, m2i: 10, sd1i: 4, sd2i: 5, n1i: 12, n2i: 18 }, { source: 'means' });
  const b = C.compute('RPB', { ti: t, n1i: 12, n2i: 18 }, { source: 't' });
  const c = C.compute('RPB', { dsmd: d, n1i: 12, n2i: 18 }, { source: 'd' });
  near(a.yi, t / Math.sqrt(t * t + 28), 1e-12);          // the sample point-biserial correlation exactly
  near(b.yi, a.yi, 1e-13); near(c.yi, a.yi, 1e-13);
  near(b.vi, a.vi, 1e-13); near(c.vi, a.vi, 1e-13);
});

test('row 99, 100: phi = 0 has SE 1/sqrt(n), for a balanced and an unbalanced table', () => {
  const C = corr();
  for (const vtype of ['ST', 'LS', 'CS']) {
    const bal = C.compute('PHI', { ai: 10, bi: 10, ci: 10, di: 10 }, { vtype });
    assert.equal(bal.yi, 0); near(bal.sei, 1 / Math.sqrt(40), 1e-12);
    const unb = C.compute('PHI', { ai: 6, bi: 14, ci: 12, di: 28 }, { vtype });      // 6 x 28 = 14 x 12
    assert.equal(unb.yi, 0); near(unb.sei, 1 / Math.sqrt(60), 1e-12);
    assert.ok(Number.isFinite(unb.lb) && unb.lb < 0 && unb.ub > 0);
  }
  const z = C.compute('ZPHI', { ai: 10, bi: 10, ci: 10, di: 10 });
  assert.equal(z.yi, 0); near(z.sei, 1 / Math.sqrt(40), 1e-12);
  // a table with an empty margin has no phi: refused with the reason, no NaN row
  assert.match(refused(() => C.compute('PHI', { ai: 0, bi: 0, ci: 5, di: 5 })), /zero|undefined/i);
});

test('row 234, 95, 98: a misspelt option or a missing number is refused with a reason, never a crash or NaN', () => {
  const C = corr(), E = esPlus();
  assert.match(refused(() => C.compute('RPB', { ti: 2, n1i: 10, n2i: 10 }, { source: 't', vtype: 'ls' })), /vtype/);
  assert.match(refused(() => C.compute('RPB', { ti: 2, n1i: 10, n2i: 10 }, { source: 'T' })), /input type/i);
  assert.match(refused(() => C.compute('rpb', { ti: 2, n1i: 10, n2i: 10 }, { source: 't' })), /Unknown measure/);
  assert.match(refused(() => C.compute('PHI', { ai: 1, bi: 2, ci: 3, di: 4 }, { to: 'onlyO' })), /'to'/);
  assert.match(refused(() => C.compute('RPB', { ti: NaN, n1i: 10, n2i: 10 }, { source: 't' })), /finite number for ti/);
  assert.match(refused(() => C.compute('RPB', { ti: 2, n1i: 10 }, { source: 't' })), /finite number for n2i/);
  assert.match(refused(() => E.compute('COR', { ri: 0.3 })), /ni/);
  assert.match(refused(() => E.compute('COR', { ri: NaN, ni: 30 })), /ri/);
  assert.ok(refused(() => E.compute('COR', { ri: 1.2, ni: 30 })));
});

// ---- correlation-ma: studies that report t, F or d ----
test('row 224, 93, 107: correlation-ma keeps the sign of t and d; F needs the user to give the direction', () => {
  const t = Conv.convert('A, t, -3, 18');
  near(t.r, -3 / Math.sqrt(27), 1e-11); assert.equal(t.n, 20);
  const d = Conv.convert('A, d, -0.5, 100');
  near(d.r, -0.5 / Math.sqrt(4.25), 1e-11); assert.equal(d.assumed, true); assert.match(d.from, /equal groups assumed/);
  const f = Conv.convert('A, F, 6.25, 38'), fneg = Conv.convert('A, F, -6.25, 38');
  near(f.r, Math.sqrt(6.25 / 44.25), 1e-11); near(fneg.r, -f.r, 1e-12); assert.match(fneg.from, /negative direction/);
});

test('row 88, 89: correlation-ma uses df for t and both group sizes for d (20 and 100: 0.286, not the equal-groups 0.371)', () => {
  // t with its df needs no group sizes: r = t / sqrt(t^2 + df) is exact for any split
  near(Conv.convert('A, t, 2.5, 118').r, 2.5 / Math.sqrt(6.25 + 118), 1e-11);
  const d = Conv.convert('A, d, 0.8, 20, 100');           // a = N^2 / (n1 n2) = 7.2 (Borenstein 2009, eq. 7.8)
  near(d.r, 0.8 / Math.sqrt(0.64 + 7.2), 1e-11); near(d.r, 0.285714, 1e-5);
  assert.equal(d.n, 120); assert.equal(d.assumed, undefined);
  near(Conv.convert('A, d, 0.8, 100, 20').r, d.r, 1e-12);
});

test('row 225: correlation-ma passes 12 significant digits to the data box, not 2 decimals', () => {
  const x = Conv.convert('A, t, 2.31, 48'), exact = 2.31 / Math.sqrt(2.31 * 2.31 + 48);
  near(x.r, exact, 1e-11);
  assert.match(x.line, /^A, 0\.3163\d{8}, 50$/);
  // a tiny r is not cut to 0
  const tiny = Conv.convert('A, t, 0.001, 4000');
  near(tiny.r, 0.001 / Math.sqrt(1e-6 + 4000), 1e-9 * 1e-5 / 1e-5); assert.ok(tiny.r > 1.5e-5 && tiny.r < 1.6e-5);
});

test('row 95, 98: correlation-ma names a line it cannot convert and still converts the others', () => {
  const out = Conv.convertAll('A, t, 2.31, 48\nB, t, , 30\nC, d, 0.4\nD, q, 1, 2\nE, d, 0.45, 30, 32');
  assert.equal(out.length, 5);
  assert.deepEqual(out.map(o => !!o.error), [false, true, true, true, false]);
  for (const o of out.filter(o => o.error)) assert.ok(o.error.length > 10 && o.r === undefined);
});

// ---- correlation-ma main box: rows it cannot use ----
test('row 140 (effsize), 95 (esc): correlation-ma lists every row it leaves out, with the reason, and pools the rest', async () => {
  const { page } = await import('./p17-range-harness.mjs');
  const p = page();
  const last = p.run('A, 0.2, 50\nB, 0.3, 60\nC, 1.2, 50\nD, 0.3, 3\nE, , 40\nF, 85, 120\nG, -0.4, 70', 'FE');
  assert.equal(last.k, 3);
  assert.equal(Array.from(last.studies, s => s.label).join(' '), 'A B G');
  const rej = p.window._almCorrRejected();
  assert.equal(Array.from(rej, r => r.line).join(' '), '3 4 5 6');
  assert.match(rej[0].reason, /\|r\| >= 1/); assert.match(rej[1].reason, /n <= 3/); assert.match(rej[2].reason, /missing/);
  assert.match(p.node('f-notice').innerHTML, /4 rows were excluded/);
  // fixed-effect pooled r by hand: weights n - 3 on Fisher's z
  const z = [0.2, 0.3, -0.4].map(Math.atanh), w = [47, 57, 67];
  const mu = z.reduce((s, v, i) => s + v * w[i], 0) / 171;
  near(last.r, Math.tanh(mu), 1e-12);
  near(last.r_lo, Math.tanh(mu - 1.959963984540054 / Math.sqrt(171)), 1e-9);
});
