// brms bench, lane B (distribution helpers). The brms audit lists ~120 faults in d/p/q/r functions:
// tails that lose precision or leave [0, 1], wrong values at the edge of the support, q not the inverse of p,
// NaN turned into a number. These pins run allmeta's own helpers on the same kinds of input.
// Reference values: 80-digit series / continued fractions (Python decimal), independent of the page code.
// "Does not show these specific faults on the tested inputs" is all these pins claim.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const T = require(path.join(ROOT, 'shared/upper-tail.js'));
const S = require(path.join(ROOT, 'shared/stats-qt.js'));
const PU = require(path.join(ROOT, 'p-curve/puni-star.js'));
const SN = require(path.join(ROOT, 'p-curve/snapshot.js'));
const TES = require(path.join(ROOT, 'pubbias-tests/tes.js'))._internal;
const FSN = require(path.join(ROOT, 'pubbias-tests/fsn.js'));
const CO = require(path.join(ROOT, 'shared/copas-core.js'));
const rel = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${msg}: got ${a}, reference ${b}`);

test('AlmTail: upper tails keep relative precision far out and never leave [0, 1]', () => {
  const R = [['pnormUpper', [1.96], 0.024997895148220435], ['pnormUpper', [10], 7.619853024160525e-24], ['pnormUpper', [38], 2.88542835e-316],
    ['ptUpper', [2, 5], 0.05096973941492918], ['ptUpper', [40, 5], 9.205981085886477e-08], ['ptUpper', [1e10, 1], 3.1830988618379065e-11],
    ['ptUpper', [1e300, 1], 3.183098861837907e-301], ['ptUpper', [2, 0.1], 0.38917711390163806], ['ptUpper', [2, 0.001], 0.49758593474085805],
    ['ptUpper', [-3, 4], 0.9800290159641406], ['pchisqUpper', [10, 3], 0.018566135463043233], ['pchisqUpper', [1000, 1000], 0.49405285382923964],
    ['pchisqUpper', [5000, 5000], 0.4973403788923451], ['pchisqUpper', [2100, 2000], 0.05867111137731808], ['pchisqUpper', [1e5, 1e5], 0.4994052918952067],
    ['pchisqUpper', [1e7, 1e7], 0.4999405291960622], ['pchisqUpper', [300, 1], 3.294362383314041e-67], ['pchisqUpper', [1e-300, 0.001], 0.2920953965620405],
    ['pchisqUpper', [5, 0.001], 1.2468326381431572e-05], ['pfUpper', [3, 2, 10], 0.095367431640625], ['pfUpper', [1e6, 2, 10], 3.1249218761718614e-27],
    ['pfUpper', [1.01, 1e6, 1e6], 3.2597907372698846e-07], ['pfUpper', [5, 0.01, 0.01], 0.49600809490596565]];
  for (const [fn, args, ref] of R) rel(T[fn](...args), ref, 1e-11, `${fn}(${args})`);
  // beyond the double range the tail is 0, not negative and not NaN
  for (const v of [T.pnormUpper(40), T.pnormUpper(Infinity), T.ptUpper(1e5, 300), T.ptUpper(Infinity, 3), T.pchisqUpper(2000, 2), T.pchisqUpper(Infinity, 2), T.pchisqUpper(1e6, 1), T.pfUpper(3, 1e6, 1e6), T.pfUpper(1e300, 3, 3), T.pfUpper(Infinity, 2, 2), T.p2norm(40)]) assert.equal(v, 0);
  for (const v of [T.pnormUpper(-40), T.pnormUpper(-Infinity), T.pchisqUpper(0, 2), T.pchisqUpper(-1, 2), T.pfUpper(0, 2, 10), T.pfUpper(-1, 2, 2), T.p2norm(0)]) assert.equal(v, 1);
  assert.equal(T.pnormUpper(0), 0.5); assert.equal(T.ptUpper(0, 5), 0.5);
  // infinite degrees of freedom are the normal / chi-square limits, not NaN
  assert.equal(T.ptUpper(2, Infinity), T.pnormUpper(2)); rel(T.pfUpper(3, 2, Infinity), Math.exp(-3), 1e-12, 'pfUpper(3, 2, Inf)');
  // invalid input is NaN, never a number
  for (const v of [T.pnormUpper(NaN), T.ptUpper(2, 0), T.ptUpper(NaN, 3), T.ptUpper(2, -1), T.pfUpper(NaN, 1, 1), T.pfUpper(2, 0, 3), T.p2norm(NaN), T.p2t(NaN, 4)]) assert.ok(Number.isNaN(v));
  // a random sweep stays inside [0, 1]
  let s = 7; const u = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
  for (let i = 0; i < 4000; i++) {
    const e = (u() - 0.5) * 40, x = Math.pow(10, e) * (u() < 0.5 ? -1 : 1), d1 = Math.pow(10, (u() - 0.5) * 12), d2 = Math.pow(10, (u() - 0.5) * 12);
    for (const v of [T.pnormUpper(x), T.ptUpper(x, d1), T.pchisqUpper(Math.abs(x), d1), T.pfUpper(Math.abs(x), d1, d2)]) assert.ok(v >= 0 && v <= 1, `out of range ${v} at x=${x}, df=${d1}, ${d2}`);
  }
});

test('AlmStats (stats-qt): ordinary t quantiles and tails; q is the inverse of p', () => {
  rel(S.pt(2, 5), 0.9490302605850708, 1e-12, 'pt(2,5)'); rel(S.pt(-40, 5), 9.205981085886477e-08, 1e-10, 'pt(-40,5)');
  rel(S.pt(2, 0.1), 0.610822886098362, 1e-11, 'pt(2,0.1)'); rel(S.pt(2, 1e7), 0.9772498545540785, 1e-8, 'pt(2,1e7)');
  assert.equal(S.pt(0, 5), 0.5); assert.equal(S.pt(Infinity, 5), 1); assert.equal(S.pt(-Infinity, 5), 0);
  assert.ok(Number.isNaN(S.pt(NaN, 5))); assert.ok(Number.isNaN(S.pt(2, 0))); assert.ok(Number.isNaN(S.pt(2, NaN)));
  rel(S.qt(0.975, 1), 12.706204736174698, 1e-10, 'qt(.975,1)'); rel(S.qt(0.975, 3), 3.182446305284263, 1e-10, 'qt(.975,3)');
  rel(S.qt(0.975, 2.5), 3.5746548420036, 1e-8, 'qt(.975,2.5)'); rel(S.qt(0.975, 0.5), 164.557673480468, 1e-8, 'qt(.975,.5)');
  assert.equal(S.qt(0, 3), -Infinity); assert.equal(S.qt(1, 3), Infinity); assert.equal(S.qt(0.5, 3), 0); assert.ok(Number.isNaN(S.qt(0.3, 0)));
  // Known limit, not pinned: qt searches |t| up to about 1e15, so for df < 1 and p below ~1e-8 it returns the cap
  // (qt(1e-10, 0.5) = -1.8e15, whose tail is 7.6e-9). No page asks for df < 1.
  for (const df of [0.5, 1, 2, 2.5, 3, 7, 30, 200, 1e4]) for (const p of [1e-10, 1e-6, 0.001, 0.025, 0.2, 0.5, 0.7, 0.975, 0.999999]) if (df >= 1 || p >= 1e-6)
    assert.ok(Math.abs(S.pt(S.qt(p, df), df) - p) <= 1e-9 * Math.min(p, 1) + 1e-13, `pt(qt(${p}, ${df})) = ${S.pt(S.qt(p, df), df)}`);
  assert.equal(S.qnorm(0), -Infinity); assert.equal(S.qnorm(1), Infinity); assert.equal(S.qnorm(0.5), 0); assert.ok(Number.isNaN(S.qnorm(NaN)));
  rel(S.qnorm(1e-300), -37.0470962993612, 1e-12, 'qnorm(1e-300)'); rel(S.qnorm(0.975), 1.959963984540054, 1e-14, 'qnorm(.975)');
  rel(S.qnorm(0.9), 1.2815515655446004, 1e-14, 'qnorm(.9)'); rel(S.qnorm(0.075), -1.4395314709384563, 1e-13, 'qnorm(.075)');
  for (const z of [-37, -10, -3, -0.5, 0.5, 3]) rel(S.qnorm(z < 0 ? T.pnormUpper(-z) : 1 - T.pnormUpper(z)), z, 1e-10, `qnorm(pnorm(${z}))`);
});

test('p-curve helpers (puni-star, snapshot): normal and t tails and their inverses', () => {
  rel(PU._pnorm(-10), 7.619853024160525e-24, 1e-12, 'pnorm(-10)');
  rel(PU._qnorm(1e-300), -37.0470962993612, 1e-12, 'qnorm(1e-300)'); rel(PU._qnorm(0.975), 1.959963984540054, 1e-14, 'qnorm(.975)');
  rel(SN._ptUpper(2, 5), 0.05096973941492918, 1e-11, 'ptUpper(2,5)'); rel(SN._ptUpper(40, 5), 9.205981085886477e-08, 1e-10, 'ptUpper(40,5)');
  for (const df of [1, 2.5, 5, 30, 400]) for (const p of [1e-12, 1e-6, 0.001, 0.025, 0.3]) rel(SN._ptUpper(SN._qtUpper(p, df), df), p, 1e-8, `ptUpper(qtUpper(${p}, ${df}))`);
});

test('pubbias-tests helpers (TES, fail-safe N) and copas-core: binomial and normal edges', () => {
  // binomial pmf sums to 1 and matches closed forms at the edges, including p = 0 and p = 1
  for (const [n, p] of [[10, 0.3], [200, 0.01], [1000, 0.5], [5000, 0.999]]) { let s = 0; for (let x = 0; x <= n; x++) { const d = TES.dbinom(x, n, p); assert.ok(d >= 0 && d <= 1); s += d; } rel(s, 1, 1e-10, `sum dbinom(n=${n}, p=${p})`); }
  rel(TES.dbinom(0, 1000, 0.5), Math.pow(0.5, 1000), 1e-9, 'dbinom(0,1000,.5)');
  assert.equal(TES.dbinom(0, 10, 0), 1); assert.equal(TES.dbinom(3, 10, 0), 0); assert.equal(TES.dbinom(10, 10, 1), 1); assert.equal(TES.dbinom(3, 10, 1), 0);
  rel(TES.pnormUpper(10), 7.619853024160525e-24, 1e-10, 'tes pnormUpper(10)'); rel(TES.pnormLower(-10), 7.619853024160525e-24, 1e-10, 'tes pnormLower(-10)');
  rel(TES.qnorm(0.975), 1.959963984540054, 1e-12, 'tes qnorm'); rel(FSN._qnorm(0.975), 1.959963984540054, 1e-12, 'fsn qnorm');
  rel(FSN._logPnormUpper(40), -804.6084420137538, 1e-12, 'log upper normal tail at z = 40 (the tail itself underflows)');
  rel(CO.pnorm(-10), 7.619853024160525e-24, 1e-12, 'copas pnorm(-10)'); rel(CO.qnorm(0.975), 1.959963984540054, 1e-14, 'copas qnorm'); rel(CO.pchisq1Upper(300), 3.294362383314041e-67, 1e-10, 'copas pchisq1Upper');
});
