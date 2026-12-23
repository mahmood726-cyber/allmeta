// The exported TSA R script solved every boundary with mvtnorm::pmvnorm + uniroot. At 16 looks that did not finish in 25 min in
// webR (Miwa's cost grows about 6x per dimension: 0.1 s at 5, 0.6 s at 6, 3.8 s at 7, then hours), and at the far-tail looks it
// returned wrong boundaries (look 4 of the magnesium design: 7.3376 against the exact 8.4469) because the Genz-Bretz / Miwa
// error (1e-12 / grid) is above the 1e-17 spent there. The boundaries are now solved by exact recursive integration in base R
// (as sequential-ma's script does; webR, 16 looks, 12 s including start-up, every boundary equal to the page's to 6 decimals);
// pmvnorm remains only as a printed cross-check on looks with at most 4 dimensions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.window = globalThis;
const T = require('../../../../tsa/r-check.js');
const studies = Array.from({ length: 16 }, (_, i) => ({ label: 's' + i, est: -0.2, se: 0.3 }));
const state = { studies, ris: { mode: 'calc', delta: -0.2231, alpha: 0.05, power: 0.8, manual: NaN, D: 1 }, alpha: 0.05, model: 'FE',
  page: { k: 16, ris: 157.6, info: 1, pct: 1, z: 0, mu: 0, lo: 0, hi: 0, bnd: 2, crossed: false, tlo: 0, thi: 0 } };
test('16-look script: no pmvnorm root-finding; recursion solves the boundaries; pmvnorm only gated to <= 4 dimensions', () => {
  const s = T.buildScript(state);
  assert.ok(!/uniroot\(function\(x\) as\.numeric\(pmvnorm/.test(s), 'boundary still solved with pmvnorm + uniroot');
  assert.ok(/gs_advance/.test(s) && /gs_cross/.test(s), 'recursion missing');
  for (const m of s.matchAll(/pmvnorm\(/g)) {
    const before = s.slice(0, m.index);
    assert.ok(/length\(ix\) > 4\) next/.test(before.slice(-600)), 'pmvnorm call not gated to <= 4 dimensions');
  }
  assert.ok(!/Miwa\(steps = 1024\) else GenzBretz/.test(s), 'dimension-dependent algorithm switch (the 16-look hang) is back');
});
