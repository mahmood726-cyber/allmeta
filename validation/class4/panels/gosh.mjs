import { createRequire } from 'node:module';
import { load, put, save } from '../lib.mjs';
const req = createRequire(import.meta.url);
req('../../../shared/ma-core.js'); const G = req('../../../gosh/estimators.js'), X = req('../../../gosh/exact-enum.js');
const inp = load();
for (const d of inp.datasets) {
  const k = d.y.length;
  for (const m of inp.methods) {
    const e = G.enumerate(d.y, d.se, m, {});
    put(`${d.id}|${m}|n|nsub`, e.n);
    for (let r = 0; r < e.n; r++) {
      const g = `${d.id}|${m}|m${e.mask[r]}`;
      for (const f of ['QE', 'I2', 'H2', 'tau2', 'estimate']) put(`${g}|${f}`, Number.isNaN(e[f][r]) ? null : e[f][r]);
      put(`${g}|k`, e.size[r]);
    }
  }
  for (const model of ['FE', 'DL']) {
    const g = `${d.id}|exact${model}`; let s = null;
    try { s = X.run(d.y, d.se, model, { quantiles: true }); } catch (err) { s = null; }
    const P = (f, v) => put(`${g}|${f}`, s ? v : null);
    P('nsub', s && s.n_subsets);
    for (const f of ['mean_est', 'min_est', 'max_est', 'mean_i2', 'max_i2', 'mean_q', 'max_q', 'q25_est', 'median_est', 'q75_est', 'q25_i2', 'median_i2', 'q75_i2']) P(f, s && s[f]);
    if (model === 'DL') P('mean_tau2', s && s.mean_tau2);
    for (let i = 0; i < k; i++) for (const f of ['with_mean', 'without_mean', 'with_i2', 'without_i2']) P(`s${i + 1}_${f}`, s && s.per_study[i][f]);
  }
}
save();
