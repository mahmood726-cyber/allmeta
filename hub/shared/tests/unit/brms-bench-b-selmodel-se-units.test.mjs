// shared/selmodel.js (Vevea-Hedges step model): the SE of the adjusted mean must scale with the unit of
// the effects. It came from a finite-difference Hessian whose step was max(1e-4, |x| * 1e-3) in outcome
// units, so for effects with SEs of ~0.02 the SE was 2% too small, for SEs of ~0.002 12% too small, for
// effects entered in units of 1e-6 43% too small, and for units of 1e6 it was NaN (pivot test 1e-14 in
// outcome units). mu, tau2, delta and the LRT p were already unit-free. The pubbias-tests page shows
// delta, the LRT p and the adjusted mean from this engine, not the SE, so no page number is involved;
// the SE is part of the engine's return value. Found with the unit-scaling probe of the brms bench.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
globalThis.AlmMaCore = require(path.join(ROOT, 'shared/ma-core.js'));
const S = require(path.join(ROOT, 'shared/selmodel.js'));
const P = require(path.join(ROOT, 'pubbias-tests/selmodel-panel.js'));

function lcg(s) { return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296; }
function rn(u) { return Math.sqrt(-2 * Math.log(u() + 1e-300)) * Math.cos(2 * Math.PI * u()); }
function data(scale) {
  const u = lcg(11), y = [], v = [];
  for (let i = 0; i < 12; i++) { const s = 0.1 + 0.3 * u(); y.push((0.3 + 0.15 * rn(u) + s * rn(u)) * scale); v.push(s * s * scale * scale); }
  return { y, v };
}
const at1 = (() => { const d = data(1); return S.fit(d.y, d.v, { steps: [0.025], method: 'REML' }); })();
const panel = (() => { const d = data(1); return P.fit(d.y, d.v, { type: 'stepfun', steps: [0.025] }); })();

test('at ordinary scale the SE agrees with the selection panel (analytic route)', () => {
  assert.ok(Math.abs(at1.se - panel.se) <= 1e-4 * panel.se, `engine ${at1.se}, panel ${panel.se}`);
});
for (const scale of [1e-6, 1e-4, 1e-3, 1e-2, 0.1, 10, 1e3, 1e6]) {
  test(`effects multiplied by ${scale}: SE is multiplied by ${scale}`, () => {
    const d = data(scale), r = S.fit(d.y, d.v, { steps: [0.025], method: 'REML' });
    assert.ok(Math.abs(r.mu / scale - at1.mu) <= 1e-4 * Math.abs(at1.mu), `mu ${r.mu / scale} vs ${at1.mu}`);
    assert.ok(Math.abs(r.delta[1] - at1.delta[1]) <= 1e-3 * at1.delta[1], `delta ${r.delta[1]} vs ${at1.delta[1]}`);
    assert.ok(Math.abs(r.LRTp - at1.LRTp) <= 1e-5, `LRT p ${r.LRTp} vs ${at1.LRTp}`);
    assert.ok(Number.isFinite(r.se) && Math.abs(r.se / scale - at1.se) <= 1e-3 * at1.se, `SE / scale = ${r.se / scale}, at scale 1 ${at1.se}`);
  });
}
