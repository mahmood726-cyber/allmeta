// [B2] meta-regression, KNOWN_BUGS B6: the multiple-moderator ML panel must not depend on the
// outcome's units. Rescaling y by c and v by c^2 must scale tau2 by c^2 and beta by c, and leave the
// likelihood-ratio test unchanged (it is unit-free). On main the absolute convergence floor
// 1e-12*max(1, var(y)) makes tau2 move by up to ~7% and the LRT by ~1e-4 after a change of units.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
const ctx = vm.createContext({ console }); ctx.globalThis = ctx;
vm.runInContext(read('meta-regression/plus-engine.js'), ctx);
const corpus = JSON.parse(read('meta-regression/validate/plus/corpus.json'));

test('B6: tau2, beta and the LRT are equivariant to a change of outcome units (every pinned configuration, c = 1e-3, 1e-2, 1e2)', () => {
  const bad = []; let n = 0;
  for (const c of corpus) {
    const a = ctx.AlmMetaPlus.compute(c); if (a.status !== 'ok') continue;
    const yScale = Math.sqrt(c.yi.reduce((s, y) => s + y * y, 0) / c.yi.length) || 1;
    for (const s of [1e-3, 1e-2, 1e2]) {
      const b = ctx.AlmMetaPlus.compute({ ...c, yi: c.yi.map(y => y * s), vi: c.vi.map(v => v * s * s) }); n++;
      if (b.status !== 'ok') { bad.push(`${c.id} x${s}: refused (${b.reason})`); continue; }
      const dLRT = Math.abs(b.comparison.LRT - a.comparison.LRT) / Math.max(1, a.comparison.LRT);
      // tau2 compared on the scale of the outcome (a tau2 that is numerically zero stays near zero)
      const dTau = Math.abs(b.full.tau2 / (s * s) - a.full.tau2) / (yScale * yScale);
      const dBeta = Math.max(...a.full.beta.map((v, i) => Math.abs(b.full.beta[i] / s - v) / Math.max(yScale, Math.abs(v))));
      if (dLRT > 1e-7 || dTau > 1e-8 || dBeta > 1e-8) bad.push(`${c.id} x${s}: dLRT ${dLRT.toExponential(2)} dTau2 ${dTau.toExponential(2)} dBeta ${dBeta.toExponential(2)}`);
    }
  }
  assert.ok(n > 400, 'covered the pinned corpus');
  assert.deepEqual(bad.slice(0, 5), [], `${bad.length} of ${n} rescaled fits changed`);
});
