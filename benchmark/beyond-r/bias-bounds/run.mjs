// Seeded simulation for shared/bias-bounds.js; settings in PROTOCOL.md. Writes results.json and RESULTS-tables.md.
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), here = new URL('.', import.meta.url);
const MA = require('../../../shared/ma-core.js'), CD = require('../../../shared/cross-design.js'), B = require('../../../shared/bias-bounds.js');
const N = Number(process.env.N || 10000), LIMIT = 0.2, z = 1.959963984540054;
const SCEN = [
  ['A', 'none', () => 0, 0, 0, 8201], ['B', 'all +0.1', () => 0.1, 0, 0, 8202], ['C', 'all +0.2 (at the limit)', () => 0.2, 0, 0, 8203],
  ['D', '+0.2 or -0.2 at random', (r) => (r.uniform() < 0.5 ? -0.2 : 0.2), 0, 0, 8204], ['E', 'all +0.3 (limit broken)', () => 0.3, 0, 0, 8205],
  ['F', 'all +0.2, tau 0.1', () => 0.2, 0.1, 0.1, 8206], ['G', 'none, tau 0.1', () => 0, 0.1, 0.1, 8207], ['H', 'all +0.2, tau 0.2 (method given 0.1)', () => 0.2, 0.2, 0.1, 8208],
];
const METHODS = ['Trials only (REML, Wald)', 'Trials only (REML, Hartung-Knapp)', 'Trials only (same tau as the method)', 'Naive pool of all studies (REML)', 'Power prior, alpha 0.5', 'Design-bias, normal prior', 'Bias limit, inverse-variance weights', 'Bias limit, chosen weights'];
const variances = (r) => [0, 1, 2, 3, 4].map(() => ({ design: 'rct', vi: (0.15 + 0.15 * r.uniform()) ** 2 })).concat([0, 1, 2, 3, 4].map(() => ({ design: 'obs', vi: (0.05 + 0.1 * r.uniform()) ** 2 })));
function reml(rows, hk) {
  const y = rows.map((r) => r.yi), v = rows.map((r) => r.vi), t2 = MA.tau2REML(y, v);
  let W = 0, m = 0, Q = 0; v.forEach((x, i) => { W += 1 / (x + t2); m += y[i] / (x + t2); }); m /= W;
  v.forEach((x, i) => { Q += (y[i] - m) ** 2 / (x + t2); });
  const k = y.length, h = hk ? MA._qt(0.975, k - 1) * Math.sqrt(Math.max(1, Q / (k - 1)) / W) : z / Math.sqrt(W);
  return [m, m - h, m + h];
}
const out = [];
for (const [id, label, bias, tau, given, seed] of SCEN) {
  const r = B.rng(seed), acc = METHODS.map(() => ({ e: 0, s: 0, c: 0, l: 0 })); let rejected = 0;
  for (let n = 0; n < N; n++) {
    const rows = variances(r); rows.forEach((s) => { s.yi = (s.design === 'obs' ? bias(r) : 0) + Math.sqrt(s.vi + tau * tau) * r.normal(); });
    const rct = rows.filter((s) => s.design === 'rct'), f = B.fit(rows, { boundObs: LIMIT, tau: given, tipping: false }), pp = CD.fit_powerPrior(rows, 0.5), dp = CD.fit_designBiasPrior(rows, { mean: 0, sd: LIMIT / 1.96 });
    if (f.compatP < 0.05) rejected++;
    [reml(rct), reml(rct, true), [f.rctOnly.mu, f.rctOnly.lo, f.rctOnly.hi], reml(rows), [pp.mu, pp.ci_lo, pp.ci_hi], [dp.mu, dp.ci_lo, dp.ci_hi], [f.ivWeights.mu, f.ivWeights.lo, f.ivWeights.hi], [f.mu, f.lo, f.hi]]
      .forEach(([m, lo, hi], i) => { const a = acc[i]; a.e += m; a.s += m * m; a.l += hi - lo; if (lo <= 0 && hi >= 0) a.c++; });
  }
  out.push({ id, label, seed, rejected: rejected / N, methods: acc.map((a, i) => ({ method: METHODS[i], bias: a.e / N, rmse: Math.sqrt(a.s / N), coverage: a.c / N, length: a.l / N })) });
}
const r9 = B.rng(8209), lens = [0.05, 0.1, 0.2, 0.4, 0.8].map((b) => ({ limit: b, ratio: 0, ivRatio: 0, share: 0 })), M = Math.min(N, 2000);
for (let n = 0; n < M; n++) { const rows = variances(r9).map((s) => ({ ...s, yi: 0 })); for (const x of lens) { const f = B.fit(rows, { boundObs: x.limit, tipping: false }), b = f.rctOnly.half; x.ratio += f.half / b / M; x.ivRatio += f.ivWeights.half / b / M; x.share += f.shareObs / M; } }
fs.writeFileSync(new URL('results.json', here), JSON.stringify({ N, limit: LIMIT, scenarios: out, lengths: lens }, null, 1) + '\n');
const p = (x) => (100 * x).toFixed(1) + '%';
let md = `${N} simulated reviews per scenario, limit on observational bias ${LIMIT}. Largest Monte Carlo standard error of a coverage: ${(100 * Math.max(...out.flatMap((s) => s.methods.map((m) => Math.sqrt(m.coverage * (1 - m.coverage) / N))))).toFixed(2)} points.\n`;
for (const s of out) md += `\n### ${s.id}. Observational bias: ${s.label}\n\n| Method | Bias | RMSE | Coverage | Mean length |\n|---|---|---|---|---|\n` + s.methods.map((m) => `| ${m.method} | ${m.bias.toFixed(3)} | ${m.rmse.toFixed(3)} | ${p(m.coverage)} | ${m.length.toFixed(3)} |`).join('\n') + `\n\nModel check rejects the limits at 5%: ${p(s.rejected)}.\n`;
md += '\n### Mean interval length relative to the trials alone\n\n| Limit | Chosen weights | Inverse-variance weights | Share given to observational studies |\n|---|---|---|---|\n' + lens.map((x) => `| ${x.limit} | ${x.ratio.toFixed(3)} | ${x.ivRatio.toFixed(3)} | ${p(x.share)} |`).join('\n') + '\n';
fs.writeFileSync(new URL('RESULTS-tables.md', here), md); console.log(md);
