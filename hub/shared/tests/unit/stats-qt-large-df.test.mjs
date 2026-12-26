// shared/stats-qt.js (AlmStats) and the t quantile inside shared/ma-core.js at infinite and very large
// degrees of freedom, and for a missing probability. Before the fix:
//   pt(3, Inf) was NaN and qt(0.6, Inf) was 1.0000 (normal quantile 0.2533);
//   pt and qt lost digits from about 1e9 df (2% wrong at 1e13 df; pt = 0.5 for every t from 1e20 df,
//   qt(0.975, 1e100) = 4.4e15);
//   qt(NaN, 3) returned -1.0000 and qt(-0.1, 3) returned -Infinity;
//   ma-core's own quantile (used when stats-qt.js is not loaded) gave 1.2e-60 for infinite df.
// Reference: R 4.5.1 pt() and qt() (stats-qt-large-df-reference.R -> .json; 216 values, df 0.5 to Inf).
// shared/upper-tail.js ptUpper (AlmTail, the accurate upper tail used for p-values) had the same fault from
// about 1e10 df: 14% wrong at pt(2, 1e16), 4.6 times too large at pt(6, 1e100), 1e197 times at pt(30, 1e20)
// (stats-qt-large-df-upper-reference.R -> .json; 184 upper tails, df 4e5 to Inf).
// No page was found that reaches these df (they are k - 1 or k - p); the fault is in the shared engine.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../../../../shared/stats-qt.js');
const REF = JSON.parse(readFileSync(new URL('./stats-qt-large-df-reference.json', import.meta.url), 'utf8'));
const dfOf = (r) => (r.df === 'Inf' ? Infinity : r.df);
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);

test('pt agrees with R for every df from 0.5 to infinity (120 values)', () => {
  const rows = REF.filter((r) => r.f === 'pt');
  assert.equal(rows.length, 120);
  for (const r of rows) assert.ok(rel(S.pt(r.x, dfOf(r)), r.v) < 1e-9, `pt(${r.x}, ${r.df}) = ${S.pt(r.x, dfOf(r))}, R ${r.v}`);
});

test('qt agrees with R for df of 1e6 and above, including infinity', () => {
  const rows = REF.filter((r) => r.f === 'qt' && dfOf(r) >= 1e6);
  assert.ok(rows.length >= 48);
  for (const r of rows) assert.ok(rel(S.qt(r.x, dfOf(r)), r.v) < 1e-9, `qt(${r.x}, ${r.df}) = ${S.qt(r.x, dfOf(r))}, R ${r.v}`);
});

test('qt at ordinary df is unchanged in accuracy (central probabilities, df 1 to 1e5)', () => {
  const rows = REF.filter((r) => r.f === 'qt' && dfOf(r) >= 1 && dfOf(r) < 1e6 && r.x > 1e-9);
  for (const r of rows) assert.ok(rel(S.qt(r.x, dfOf(r)), r.v) < 1e-8, `qt(${r.x}, ${r.df}) = ${S.qt(r.x, dfOf(r))}, R ${r.v}`);
});

test('a missing or impossible probability has no quantile', () => {
  for (const p of [NaN, -0.1, 1.1, undefined]) assert.ok(Number.isNaN(S.qt(p, 3)), `qt(${p}, 3) = ${S.qt(p, 3)}`);
  assert.equal(S.qt(0, 3), -Infinity);
  assert.equal(S.qt(1, 3), Infinity);
  assert.equal(S.qt(0.5, 3), 0);
});

test('the far tail at fractional df is found (bracket no longer stops at 1e15)', () => {
  const r = REF.find((x) => x.f === 'qt' && x.df === 0.5 && x.x === 1e-10);
  assert.ok(rel(S.qt(1e-10, 0.5), r.v) < 1e-5, `qt(1e-10, 0.5) = ${S.qt(1e-10, 0.5)}, R ${r.v}`);
});

test("ma-core's own t quantile (no stats-qt.js loaded) at infinite and very large df", () => {
  const saved = globalThis.AlmStats;
  delete globalThis.AlmStats;
  try {
    const M = require('../../../../shared/ma-core.js');
    for (const r of REF.filter((x) => x.f === 'qt' && dfOf(x) >= 1e6 && x.x >= 0.6 && x.x <= 0.9999)) {
      const got = M._qt(r.x, dfOf(r));
      assert.ok(rel(got, r.v) < 1e-7, `ma-core _qt(${r.x}, ${r.df}) = ${got}, R ${r.v}`);
    }
    assert.ok(Number.isNaN(M._qt(NaN, 3)));
    assert.ok(rel(M._qt(0.975, 4), 2.7764451051977987) < 1e-8);
  } finally { if (saved) globalThis.AlmStats = saved; }
});

const UP = JSON.parse(readFileSync(new URL('./stats-qt-large-df-upper-reference.json', import.meta.url), 'utf8')).rows
  .filter((r) => r.up > 0).map((r) => ({ t: r.t, df: r.df === 'Inf' ? Infinity : r.df, up: r.up }));

test('the upper tail P(T > t) agrees with R from 4e5 df to infinity (shared/upper-tail.js)', () => {
  const U = require('../../../../shared/upper-tail.js');
  assert.ok(UP.length >= 150);   // t = 300 underflows to 0 in R and is left out
  for (const r of UP) {
    const tol = r.df > 1e7 && r.df < 1e9 ? 5e-10 : 1e-8;   // unchanged incomplete-beta path up to 1e7 df
    assert.ok(rel(U.ptUpper(r.t, r.df), r.up) < tol, `ptUpper(${r.t}, ${r.df}) = ${U.ptUpper(r.t, r.df)}, R ${r.up}`);
  }
  assert.equal(U.ptUpper(0, 1e20), 0.5);
  assert.equal(U.ptUpper(Infinity, 1e20), 0);
  assert.equal(U.ptUpper(-Infinity, 1e20), 1);
});

test('the lower tail of stats-qt pt for negative t agrees with R at very large df', () => {
  for (const r of UP.filter((x) => x.df >= 1e7 && Math.abs(x.t) <= 6)) {
    assert.ok(rel(S.pt(-r.t, r.df), r.up) < 1e-9, `pt(${-r.t}, ${r.df}) = ${S.pt(-r.t, r.df)}, R ${r.up}`);
  }
});
