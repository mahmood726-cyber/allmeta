// pubbias-tests main results table (inline engine in pubbias-tests/index.html): the Thompson-Sharp test and the
// trim-and-fill row estimate tau^2 by REML with Fisher scoring that stops when the change is below 1e-5 in absolute
// terms (metafor's default threshold, copied on purpose: the table is pinned to metafor). For effects on a small scale
// (tau^2 near 1e-9) the iteration stops after the first step, so the same studies in another unit give another z, p and
// estimate: BCG x 1e-4, Thompson-Sharp p 0.4222 -> 0.4256.
// Decision (24 Dec 2026): KEEP the table's numbers (frozen R-replay contract) and show a note when a refit on
// standardised effects (divided by the median SE, iterated to 1e-10, scaled back) disagrees with the table.
// This test checks: the table values are what they were; the standardised refit does not depend on the unit and equals
// the independently coded panel engines (regtest-variants.js, trimfill-options.js, stop rule 1e-12); the flag and the
// note appear for small units only.
// Found with the related-package fault register, lane "sel", altmeta row 219 (absolute tolerances).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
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

test('tests without an iterative tau^2 do not depend on the unit (control)', () => {
  const a = E.eggerGeneric(rows(1)), b = E.beggMazumdar(rows(1));
  for (const c of [1e-4, 1e3]) {
    const a2 = E.eggerGeneric(rows(c)), b2 = E.beggMazumdar(rows(c));
    assert.ok(rel(a.p, a2.p) < 1e-9, 'Egger p x' + c); assert.ok(rel(b.p, b2.p) < 1e-9, 'Begg p x' + c);
  }
});

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const TF = require('../../../../pubbias-tests/trimfill-options.js');
const RT = require('../../../../pubbias-tests/regtest-variants.js');
const V = SE.map((s) => s * s);
const check = (c) => { const r = rows(c), tf = E.trimFill(r), ts = E.thompsonSharp(r); return { tf, ts, chk: E.remlUnitCheck(r, tf, ts) }; };

test('the table keeps metafor\'s rule: values at the original scale and at x 1e-4 are the ones shown before', () => {
  const a = check(1), b = check(1e-4);
  // values of main before this change (PR #1666 body): the frozen behaviour
  assert.ok(Math.abs(a.ts.statistic - 0.8026) < 5e-5 && Math.abs(a.ts.p - 0.4222) < 5e-5);
  assert.ok(Math.abs(a.tf.est - 0.65708) < 5e-6 && Math.abs(a.tf.se - 0.17853) < 5e-6 && a.tf.k0 === 1);
  assert.ok(Math.abs(b.ts.statistic - 0.7968) < 5e-5 && Math.abs(b.ts.p - 0.4256) < 5e-5);
  assert.ok(Math.abs(b.tf.est / 1e-4 - 0.65716) < 5e-6 && Math.abs(b.tf.se / 1e-4 - 0.17894) < 5e-6);
  assert.deepEqual(Object.keys(a.tf), ['k0', 'est', 'se', 'tau2', 'k'], 'trimFill() return object is the frozen contract');
});

test('standardised refit: the same z, p, k0, estimate and SE whatever the unit of the effects', () => {
  const a = check(1).chk;
  for (const c of [1e3, 1e-2, 1e-4, 1e-6, 1e-9]) {
    const b = check(c).chk;
    assert.ok(rel(a.thompson.statistic, b.thompson.statistic) < 1e-9 && rel(a.thompson.p, b.thompson.p) < 1e-9, `x${c}: z ${b.thompson.statistic}`);
    assert.ok(rel(a.thompson.tau2 * c * c, b.thompson.tau2) < 1e-9, `x${c}: tau2`);
    assert.equal(b.trimfill.k0, a.trimfill.k0);
    assert.ok(rel(a.trimfill.est * c, b.trimfill.est) < 1e-9 && rel(a.trimfill.se * c, b.trimfill.se) < 1e-9, `x${c}: estimate ${b.trimfill.est / c}`);
    assert.ok(rel(a.scale * c, b.scale) < 1e-12);
  }
});

test('standardised refit equals the separately coded panel engines (Fisher scoring to 1e-12) at the original scale', () => {
  const a = check(1).chk, rt = RT.regtest(Y, V, { method: 'REML', test: 'z' }), tf = TF.trimfill(Y, V, { method: 'REML' });
  assert.ok(rel(a.thompson.statistic, rt.zval) < 1e-8 && rel(a.thompson.p, rt.pval) < 1e-8, `z ${a.thompson.statistic} against ${rt.zval}`);
  assert.equal(a.trimfill.k0, tf.k0);
  assert.ok(rel(a.trimfill.est, tf.fit.est) < 1e-8 && rel(a.trimfill.se, tf.fit.se) < 1e-8, `estimate ${a.trimfill.est} against ${tf.fit.est}`);
});

test('flag and note: absent for ordinary units, present for small units and stating the converged values', () => {
  for (const c of [1, 1e3]) {
    const { tf, ts, chk } = check(c);
    assert.equal(chk.flag, false, 'x' + c); assert.equal(E.remlUnitNote(chk, tf, ts), '');
  }
  for (const c of [1e-4, 1e-6]) {
    const { tf, ts, chk } = check(c);
    assert.equal(chk.flag, true, 'x' + c); assert.equal(chk.thompsonDiffers, true); assert.equal(chk.trimfillDiffers, true);
    const note = E.remlUnitNote(chk, tf, ts);
    assert.match(note, /metafor/); assert.match(note, /median SE/);
    assert.match(note, /Thompson-Sharp z = 0\.8026, p = 0\.4222 \(table: z = 0\.7968, p = 0\.4256\)/);
    assert.match(note, /trim and fill k0 = 1, adjusted estimate 6\.5708e-[57]|adjusted estimate 0\.000065708/);
  }
});

test('page wiring: the note has its own element, hidden until needed, and the export carries the flag only then', () => {
  const html = read('pubbias-tests/index.html');
  assert.match(html, /<p id="reml-unit-note"[^>]*\bhidden\b[^>]*><\/p>/);
  assert.match(html, /unitEl\.hidden = !unitText/);
  assert.match(html, /if \(unitChk && unitChk\.flag\) _lastResults\.reml_unit_check = /);
});

// Second review (reviewer D), nit 1: the refit first uses a stop threshold of 1e-10 and, when that does not converge, the
// default threshold on the standardised effects. The note said "Fitted to convergence" in both cases.
test('review D: the note says "fitted to convergence" only for a refit that met the strict threshold', () => {
  const r = rows(1e-4), tf = E.trimFill(r), ts = E.thompsonSharp(r);
  // ordinary case: both refits meet 1e-10
  const ok = E.remlUnitCheck(r, tf, ts);
  assert.equal(ok.thompsonStrict, true); assert.equal(ok.trimfillStrict, true);
  assert.match(E.remlUnitNote(ok, tf, ts), /Fitted to convergence on standardised effects/);
  // stand-in fitters whose first call (the strict one) fails as Fisher scoring does, and whose second call is the real fit
  const failFirst = (fn) => { let n = 0; return (x) => { if (n++ === 0) throw new Error('Fisher scoring algorithm did not converge.'); return fn(x); }; };
  const fb = E.remlUnitCheck(r, tf, ts, { thompsonSharp: failFirst(E.thompsonSharp), trimFill: E.trimFill });
  assert.equal(fb.thompsonStrict, false, 'the fallback is recorded'); assert.equal(fb.trimfillStrict, true);
  assert.ok(fb.thompson && Number.isFinite(fb.thompson.statistic));
  const note = E.remlUnitNote(fb, tf, ts);
  assert.ok(note.length > 0);
  assert.doesNotMatch(note, /Fitted to convergence on standardised effects/, 'claims convergence for a refit that fell back: ' + note);
  assert.match(note, /Thompson-Sharp z = [-\d.]+, p = [\d.]+ \(default stopping rule; a stricter one did not converge/);
  assert.match(note, /trim and fill k0 = 1, adjusted estimate [^;]*\(fitted to convergence/);
  // both fall back
  const fb2 = E.remlUnitCheck(r, tf, ts, { thompsonSharp: failFirst(E.thompsonSharp), trimFill: failFirst(E.trimFill) });
  assert.equal(fb2.trimfillStrict, false);
  assert.doesNotMatch(E.remlUnitNote(fb2, tf, ts), /to convergence/);
  // both calls fail: no refit, no claim
  const none = E.remlUnitCheck(r, tf, ts, { thompsonSharp: () => { throw new Error('x'); }, trimFill: () => { throw new Error('x'); } });
  assert.equal(none.thompson, null); assert.equal(none.trimfill, null); assert.equal(none.flag, false);
});

// Second check, 26 Dec 2026: seven studies on a 0.1 grid, tau^2 = 0 (the stop rule plays no part). Dividing by the median SE
// (0.2) rounds the tied distances from the centre, k0 went 3 -> 2, and the note blamed the REML stop rule and "small units".
test('a k0 that moves only through rounding of tied distances is not put down to the unit', () => {
  const r = [[0.4, 0.2], [0.3, 0.2], [0.3, 0.2], [0.2, 0.2], [0.2, 0.1], [0.5, 0.2], [0.4, 0.2]].map(([te, se]) => ({ te, se }));
  const tf = E.trimFill(r), ts = E.thompsonSharp(r), chk = E.remlUnitCheck(r, tf, ts);
  assert.equal(tf.k0, 3); assert.ok(tf.tau2 < 1e-12, 'tau^2 ' + tf.tau2);
  assert.equal(chk.trimfillDiffers, false); assert.equal(chk.trimfill.k0, 3);
  assert.equal(E.remlUnitNote(chk, tf, ts), '');
});
