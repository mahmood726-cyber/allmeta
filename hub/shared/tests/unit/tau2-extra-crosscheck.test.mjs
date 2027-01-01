// shared/tau2-extra.js (HSk, GENQ, GENQM) duplicates estimators the heterogeneity page already ships in tau2-more-panel.js
// (validated against metafor 5.x there). The two implementations must agree, so the page needs no second selector entry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../../../../shared/tau2-extra.js');
const M = require('../../../../heterogeneity/tau2-more-panel.js');

const SETS = {
  example: { y: [-0.20, -0.35, 0.05, -0.50, 0.12, -0.28, -0.10, -0.45], se: [0.10, 0.12, 0.18, 0.15, 0.11, 0.09, 0.14, 0.20] },
  wide: { y: [0.9, -0.4, 0.3, 1.7, -1.1, 0.2], se: [0.3, 0.5, 0.2, 0.6, 0.4, 0.35] },
  two: { y: [0.2, 0.9], se: [0.1, 0.25] },
};
for (const [name, s] of Object.entries(SETS)) {
  test(`tau2-extra equals the heterogeneity page panel: ${name}`, () => {
    const vi = s.se.map((x) => x * x), a = vi.map((v) => 1 / Math.sqrt(v)); // the page default weights "1/SE" (Jackson 2013), as in metafor examples
    const rows = Object.fromEntries(['HSk', 'GENQ', 'GENQM'].map((m) => [m, M.estimate(s.y, vi, m, { weights: 'invse' })]));
    for (const [m, f] of [['HSk', () => E.tau2HSk(s.y, vi)], ['GENQ', () => E.tau2GENQ(s.y, vi, a)], ['GENQM', () => E.tau2GENQM(s.y, vi, a)]]) {
      const page = rows[m];
      assert.ok(page && !page.refused, `${m} computed by the page panel`);
      const x = f();
      assert.ok(Math.abs(page.tau2 - x) <= 1e-7 * Math.max(1, Math.abs(x)), `${name} ${m}: page ${page.tau2} vs shared ${x}`);
    }
  });
}
