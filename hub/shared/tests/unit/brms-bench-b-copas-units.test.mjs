// copas (shared/copas-core.js, a port of metasens::copas including R's optimiser): multiplying every effect
// and SE by a constant should multiply the adjusted estimate and its SE by that constant and leave every
// p-value alone. It does not: with a 12-study example the residual-selection-bias p is 0.4217 at scale 1,
// 0.7230 with the effects in units of 1e-3 and 1.0000 in units of 1e-6. The cause is in the ported R code
// path (optim's finite-difference steps and tolerances are absolute), so metasens is expected to show the
// same; that is NOT yet confirmed in R (needs one run on pc2).
// Decision of 24 Dec 2026: keep the metasens-style numbers and show a visible note when the unit moves them.
// copas/copas-unit-note.js refits the data divided by the median SE and reports a difference. This file pins:
// the numbers at scale 1 are unchanged, there is no note at scale 1, and there is a note at 1e-3.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const C = require(path.join(ROOT, 'shared/copas-core.js'));
const U = require(path.join(ROOT, 'copas/copas-unit-note.js'));
function lcg(s) { return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296; }
function rn(u) { return Math.sqrt(-2 * Math.log(u() + 1e-300)) * Math.cos(2 * Math.PI * u()); }
function args(scale) {
  const u = lcg(11), TE = [], seTE = [];
  for (let i = 0; i < 12; i++) { const s = 0.1 + 0.3 * u(); TE.push((0.3 + 0.15 * rn(u) + s * rn(u)) * scale); seTE.push(s * scale); }
  return { TE, seTE };
}
function run(scale) { const a = args(scale); const fit = C.copas(a); return { a, fit, res: U.check(C, a, fit) }; }

const at1 = run(1);
test('scale 1: the displayed numbers are unchanged (pin)', () => {
  const f = at1.fit;
  assert.ok(Math.abs(f.TE_adjust - 0.168443) < 5e-6, `TE_adjust ${f.TE_adjust}`);
  assert.ok(Math.abs(f.seTE_adjust - 0.073941) < 5e-6, `seTE_adjust ${f.seTE_adjust}`);
  assert.ok(Math.abs(f.pval_rsb_adj - 0.4217) < 5e-4, `pval_rsb_adj ${f.pval_rsb_adj}`);
});
test('scale 1: checked, no note', () => {
  assert.equal(at1.res.checked, true);
  assert.equal(at1.res.differs, false, JSON.stringify(at1.res));
  assert.equal(U.message(at1.res), '');
});
for (const scale of [0.1, 10, 100]) {
  test(`effects in units of ${scale}: headline results agree with the standardised refit, no note`, () => {
    const r = run(scale);
    assert.equal(r.res.differs, false, JSON.stringify(r.res));
    assert.ok(Math.abs(r.fit.pval_rsb_adj - at1.fit.pval_rsb_adj) < 5e-4);
  });
}
test('effects in units of 1e-3: the displayed p is the unit-dependent one (kept), and the note says so', () => {
  const r = run(1e-3);
  assert.ok(Math.abs(r.fit.pval_rsb_adj - 0.7230) < 5e-3, `displayed residual-bias p ${r.fit.pval_rsb_adj}`);
  assert.equal(r.res.differs, true);
  assert.ok(r.res.reasons.includes('p'), r.res.reasons.join(','));
  assert.ok(Math.abs(r.res.standardised.p - 0.4217) < 5e-4, `standardised p ${r.res.standardised.p}`);
  assert.ok(Math.abs(r.res.standardised.TE / 1e-3 - 0.168443) < 5e-6);
  const msg = U.message(r.res);
  assert.match(msg, /depend on the unit/);
  assert.match(msg, /residual-bias p 0\.4217 \(shown: 0\.72/);
});
test('effects in units of 1e-6 and 1e6: note', () => {
  for (const s of [1e-6, 1e6]) assert.equal(run(s).res.differs, true, `scale ${s}`);
});
test('a refused fit is not checked', () => {
  const res = U.check(C, { TE: [1, 2], seTE: [1, 1] }, { refused: 'k<3' });
  assert.equal(res.checked, false);
  assert.equal(U.message(res), '');
});
test('the page loads the helper, has the note element and renders it after each fit', () => {
  const html = fs.readFileSync(path.join(ROOT, 'copas/index.html'), 'utf8');
  assert.match(html, /<script src="copas-unit-note\.js"><\/script>/);
  assert.equal((html.match(/id="unit-note"/g) || []).length, 1);
  assert.match(html, /var fit = fitCopas\(\);\s*\n\s*renderUnitNote\(fit\);/);
});
