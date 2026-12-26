// Added after the main run: does the result depend on the two tuning values? Same design as run.mjs, 4,000 reviews a row.
import fs from 'node:fs';
import { createRequire } from 'node:module';
const S = createRequire(import.meta.url)('../../../shared/symmetry-anytime.js'), N = 4000;
const SET = [[0.4, 0.3], [0.4, 0], [0.4, 0.6], [0.4, 1], [0.1, 0.3], [0.2, 0.3], [0.8, 0.3], [1.6, 0.3]];
const ROWS = [[0, 0.25, 9201], [0, 1.5, 9202], [0.3, 0.25, 9203], [0.6, 0.5, 9204]];
let md = `| Expected effect size | Working SD | ${ROWS.map(([m, t]) => `mean ${m}, tau ${t}`).join(' | ')} |\n|---|---|${ROWS.map(() => '---|').join('')}\n`;
const rate = ROWS.map(([mean, tau, seed]) => {
  const g = S.rng(seed), hit = SET.map(() => 0);
  for (let n = 0; n < N; n++) {
    const rows = Array.from({ length: 20 }, () => { const se = 0.1 + 0.4 * g.uniform(); return { yi: mean + tau * g.normal() + se * g.normal(), vi: se * se }; });
    SET.forEach(([scale, workingTau], i) => { if (S.firstAlert(rows, { scale, workingTau }) !== null) hit[i]++; });
  }
  return hit.map((h) => h / N);
});
SET.forEach(([a, b], i) => { md += `| ${a}${i ? '' : ' (default)'} | ${b} | ${rate.map((r) => (100 * r[i]).toFixed(1) + '%').join(' | ')} |\n`; });
fs.writeFileSync(new URL('SENSITIVITY-table.md', import.meta.url), md); console.log(md);
