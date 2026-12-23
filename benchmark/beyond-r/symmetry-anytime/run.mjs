// Seeded simulation for shared/symmetry-anytime.js; settings in PROTOCOL.md. Writes results.json and RESULTS-tables.md.
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), here = new URL('.', import.meta.url);
const MA = require('../../../shared/ma-core.js'), SQ = require('../../../shared/sequential-ma.js'), S = require('../../../shared/symmetry-anytime.js');
const N = Number(process.env.N || 10000), K = 20, z = 1.959963984540054, CEIL2 = 0.25, PLAN = 10, A = 0.05;
const ROWS = [['null', 0, 0, 0, 9101], ['null', 0, 0.25, 0, 9102], ['null', 0, 0.5, 0, 9103], ['null', 0, 0.75, 0, 9104], ['null', 0, 1.5, 0, 9105], ['null, skewed effects', 0, 0.5, 1, 9106], ['power', 0.3, 0.25, 0, 9107], ['power', 0.6, 0.25, 0, 9108], ['power', 0.6, 0.5, 0, 9109]];
const RULES = ['REML, Wald', 'REML, Hartung-Knapp', 'Alpha-spending (first tenth of the reviews)', 'Anytime-valid, ceiling 0.5', 'Symmetry (new)'];
const tq = []; for (let k = 2; k <= K; k++) tq[k] = MA._qt(0.975, k - 1);
// Looks after studies 2 to 20; bound[k] belongs to the look after study k.
const bound = [Infinity, Infinity].concat(SQ.computeBoundary(Array.from({ length: K - 1 }, (_, i) => ({ t: (i + 2) / K, z: 0 })), { alpha: A, sided: 2, family: 'OBF' }).looks.map((l) => l.alpha_boundary));
if (bound.length !== K + 1 || !bound.slice(2).every((x) => x > 1.9) || !(bound[K] < 2.2)) throw new Error('unexpected boundary: ' + bound);
// Normal-mixture rule of PR #1262 with variances raised by the squared ceiling; tuned to 10 planned studies.
let x = 9; for (let i = 0; i < 200; i++) x = 1 + 2 * Math.log(1 / A) + Math.log(x);   // x = -W_{-1}(-alpha^2 / e), as in rhoFor()
const RHO_C = x - 1;
const out = [];
for (const [kind, mean, tau, skew, seed] of ROWS) {
  const g = S.rng(seed), hit = RULES.map(() => 0), at = RULES.map(() => 0);
  for (let n = 0; n < N; n++) {
    const y = [], v = [], rows = [], first = RULES.map(() => 0); let sw = 0, swy = 0, rho = 0;
    for (let k = 1; k <= K; k++) {
      const se = 0.1 + 0.4 * g.uniform(), d = skew ? tau * (-Math.log(1 - g.uniform()) - 1) : tau * g.normal();
      const yi = mean + d + se * g.normal(), vi = se * se; y.push(yi); v.push(vi); rows.push({ yi, vi });
      const w = 1 / (vi + CEIL2); if (k === 1) rho = PLAN * w / RHO_C; sw += w; swy += w * yi;
      if (!first[3] && 0.5 * Math.log(rho / (rho + sw)) + swy * swy / (2 * (rho + sw)) >= Math.log(1 / A)) first[3] = k;
      if (k < 2 || (first[0] && first[1] && (first[2] || n >= N / 10))) continue;
      const t2 = MA.tau2REML(y, v); let W = 0, m = 0, Q = 0;
      for (let i = 0; i < k; i++) { const u = 1 / (v[i] + t2); W += u; m += u * y[i]; } m /= W;
      for (let i = 0; i < k; i++) Q += (y[i] - m) ** 2 / (v[i] + t2);
      const zk = Math.abs(m) * Math.sqrt(W);
      if (!first[0] && zk > z) first[0] = k;
      if (!first[1] && zk > tq[k] * Math.sqrt(Math.max(1, Q / (k - 1)))) first[1] = k;
      if (n < N / 10 && !first[2] && zk > bound[k]) first[2] = k;
    }
    first[4] = S.firstAlert(rows) || 0;
    first.forEach((k, i) => { if (k) { hit[i]++; at[i] += k; } });
  }
  out.push({ kind, mean, tau, seed, rules: RULES.map((r, i) => ({ rule: r, reviews: i === 2 ? N / 10 : N, rate: hit[i] / (i === 2 ? N / 10 : N), studyAtAlert: hit[i] ? at[i] / hit[i] : null })) });
}
fs.writeFileSync(new URL('results.json', here), JSON.stringify({ N, K, scenarios: out }, null, 1) + '\n');
const md = `| Row | True mean | True tau | ${RULES.join(' | ')} |\n|---|---|---|${RULES.map(() => '---|').join('')}\n` + out.map((s) => `| ${s.kind} | ${s.mean} | ${s.tau} | ` + s.rules.map((r) => (100 * r.rate).toFixed(1) + '%' + (s.mean && r.rate ? ` (at study ${r.studyAtAlert.toFixed(1)})` : '')).join(' | ') + ' |').join('\n') + '\n';
fs.writeFileSync(new URL('RESULTS-tables.md', here), md); console.log(md);
