// B7 use-case run: sequential-ma with beta-spending futility on 15 looks froze the page for over 30 s (34 s here).
// Every evaluation of the information-inflation search is a full beta-spending recursion over all looks (about 2,000 x 2,000
// kernel evaluations per look); the search used 35-iteration bisection and the recursion summed the whole previous grid.
// Now: Illinois root-finding for the inflation root, and the futility recursion sums only the previous-grid points within 14 SD
// of the kernel centre. Results are unchanged (baselines below computed on main before the change; max difference 6e-13).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.window = globalThis;
const M = require('../../../../shared/sequential-ma.js');
const vi = [1.5550527903, 0.1714544513, 0.6530889951, 2.0434988180, 0.2392857143, 1.1496290862, 1.4250000000, 2.7598915989, 0.2874864719, 1.2313186813, 0.6095334686, 0.3824786325, 0.3917084378, 0.0214836050, 0.3295212783];
let c = 0; const looks = vi.map(v => { c += 1 / v; return { t: c / 157.6916, z: -3 }; });
const BASE = { OBF: { R: 1.0564600230098584, f: [0.380224777, 0.345975142] }, POCOCK: { R: 1.3127421472730931, f: [0.981533423, 0.849628178] } };
for (const fam of ['OBF', 'POCOCK']) test(`${fam}, 15 looks, futility: unchanged boundaries and finishes in under 20 s (main: 25-35 s)`, () => {
  const t0 = Date.now();
  const r = M.computeBoundary(looks, { alpha: 0.05, family: fam, futility: true, beta: 0.2 });
  const ms = Date.now() - t0;
  assert.ok(Math.abs(r.infoInflation - BASE[fam].R) < 1e-9, `R ${r.infoInflation}`);
  const f = r.looks.map(l => l.futility_boundary).filter(x => x != null);
  assert.equal(f.length, 2);
  f.forEach((x, i) => assert.ok(Math.abs(x - BASE[fam].f[i]) < 1e-8, `futility ${x} vs ${BASE[fam].f[i]}`));
  assert.ok(ms < 20000, `took ${ms} ms`);
});
