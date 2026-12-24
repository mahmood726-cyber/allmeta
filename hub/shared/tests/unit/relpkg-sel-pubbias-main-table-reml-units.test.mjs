// pubbias-tests main results table (inline engine in pubbias-tests/index.html): the Thompson-Sharp test and the
// trim-and-fill row estimate tau^2 by REML with Fisher scoring that stops when the change is below 1e-5 in absolute
// terms (as metafor's default threshold). For effects on a small scale (tau^2 near 1e-9) the iteration stops after the
// first step, so the same studies in another unit give another z, p and estimate.
// PR #1563 made the stop rule relative in the two side panels (regtest-variants.js, trimfill-options.js) but not here.
// Found with the related-package fault register, lane "sel", altmeta row 219 (absolute tolerances). TEST ONLY, red on
// main: whether to follow #1563 here (numbers for small-unit data change, metafor default no longer reproduced there)
// is the owner's call.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
function engine() {
  const src = [...read('pubbias-tests/index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).filter((s) => s.includes('__almPubBiasEngine = {'));
  assert.equal(src.length, 1, 'one inline script defines the engine');
  const stub = () => new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : stub(), apply: () => stub(), construct: () => stub(), set: () => true });
  const ctx = { console: { log() {}, warn() {}, error() {} }, document: stub(), navigator: {}, localStorage: { getItem: () => null, setItem() {} }, location: { search: '', hash: '' }, setTimeout: () => 0, addEventListener() {}, alm: stub() };
  ctx.window = ctx; ctx.globalThis = ctx; vm.createContext(ctx);
  for (const f of ['shared/upper-tail.js', 'shared/ma-core.js', 'shared/egger.js']) vm.runInContext(read(f), ctx, { filename: f });
  vm.runInContext(src[0], ctx, { filename: 'pubbias-tests/index.html#inline' });
  return ctx.__almPubBiasEngine;
}
const E = engine();
// BCG log risk ratios (metadat dat.bcg, 4 decimals), sign reversed
const Y = [0.8893, 1.5854, 1.3481, 1.4416, 0.2175, 0.7861, 1.6209, -0.0120, 0.4694, 1.3713, 0.3394, -0.4459, 0.0173];
const SE = [0.3256, 0.1946, 0.4154, 0.0200, 0.0512, 0.0069, 0.2230, 0.0040, 0.0564, 0.0730, 0.0124, 0.5325, 0.0714].map(Math.sqrt);
const rows = (c) => Y.map((y, i) => ({ te: y * c, se: SE[i] * c }));
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);
const TOL = 1e-5; // far looser than rounding error, far tighter than the fault (0.7% in z, 0.8% in p)

test('tests without an iterative tau^2 do not depend on the unit (control)', () => {
  const a = E.eggerGeneric(rows(1)), b = E.beggMazumdar(rows(1));
  for (const c of [1e-4, 1e3]) {
    const a2 = E.eggerGeneric(rows(c)), b2 = E.beggMazumdar(rows(c));
    assert.ok(rel(a.p, a2.p) < 1e-9, 'Egger p x' + c); assert.ok(rel(b.p, b2.p) < 1e-9, 'Begg p x' + c);
  }
});

test('Thompson-Sharp: z and p are the same whatever the unit of the effects', () => {
  const a = E.thompsonSharp(rows(1));
  for (const c of [1e3, 1e-4, 1e-6]) {
    const b = E.thompsonSharp(rows(c));
    assert.ok(rel(a.statistic, b.statistic) < TOL && rel(a.p, b.p) < TOL && rel(a.tau2 * c * c, b.tau2) < TOL,
      `x${c}: z ${b.statistic} against ${a.statistic}, p ${b.p} against ${a.p}, tau2 / c^2 ${b.tau2 / c / c} against ${a.tau2}`);
  }
});

test('trim and fill (REML): the estimate and its SE scale with the unit', () => {
  const a = E.trimFill(rows(1));
  for (const c of [1e3, 1e-4, 1e-6]) {
    const b = E.trimFill(rows(c));
    assert.equal(b.k0, a.k0);
    assert.ok(rel(a.est * c, b.est) < TOL && rel(a.se * c, b.se) < TOL,
      `x${c}: estimate / c ${b.est / c} against ${a.est}, SE / c ${b.se / c} against ${a.se}`);
  }
});
