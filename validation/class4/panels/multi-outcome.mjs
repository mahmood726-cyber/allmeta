import { createRequire } from 'node:module';
import { load, put, save } from '../lib.mjs';
const req = createRequire(import.meta.url);
req('../../../shared/ma-core.js'); const M = req('../../../shared/multi-outcome-ma.js');
const inp = load();
const nn = (x) => (x === null || x === undefined ? NaN : x);
for (const d of inp.datasets) {
  const K = d.K;
  const studies = d.rows.map((r) => { const y = r.y.map(nn), se = r.se.map(nn); return { y, se, V: se.map((a, i) => se.map((b, j) => (!Number.isFinite(a) || !Number.isFinite(b) ? NaN : i === j ? a * a : d.rw * a * b))) }; });
  let f = null;
  try { f = K === 2 ? M.fitBivariate(studies, { rhoWithin: d.rw }) : M.fitKvariate(studies, K); } catch (e) { f = null; }
  const g = `${d.id}|mv`;
  for (let k = 0; k < K; k++) { put(`${g}|mu${k + 1}`, f && f.mu[k]); put(`${g}|se${k + 1}`, f && f.se[k]); }
  for (let a = 0; a < K; a++) for (let b = a; b < K; b++) put(`${g}|Sigma${a + 1}${b + 1}`, f && f.Sigma_RE[a][b]);
  // univariate per-outcome REML (borrowing-of-strength baseline): rma(method = "REML")
  let u = null; try { u = M.fitUnivariatePerOutcome(studies, K); } catch (e) { u = null; }
  for (let k = 0; k < K; k++) { const h = `${d.id}|uni${k + 1}`; put(`${h}|mu`, u && u[k] && u[k].mu); put(`${h}|se`, u && u[k] && u[k].se); put(`${h}|tau2`, u && u[k] && u[k].tau2); }
}
save();
