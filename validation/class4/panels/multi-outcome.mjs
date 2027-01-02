import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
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
  if (f) put(`${g}|logLik`, -0.5 * M._replLogLik(studies, f.Sigma_RE, f.mu));
  for (let k = 0; k < K; k++) { put(`${g}|mu${k + 1}`, f && f.mu[k]); put(`${g}|se${k + 1}`, f && f.se[k]); }
  for (let a = 0; a < K; a++) for (let b = a; b < K; b++) put(`${g}|Sigma${a + 1}${b + 1}`, f && f.Sigma_RE[a][b]);
  // univariate per-outcome REML (borrowing-of-strength baseline): rma(method = "REML")
  let u = null; try { u = M.fitUnivariatePerOutcome(studies, K); } catch (e) { u = null; }
  for (let k = 0; k < K; k++) { const h = `${d.id}|uni${k + 1}`; put(`${h}|mu`, u && u[k] && u[k].mu); put(`${h}|se`, u && u[k] && u[k].se); put(`${h}|tau2`, u && u[k] && u[k].tau2); }
}
save();
// R's fit evaluated on the page's own REML likelihood (mu given Sigma by GLS), written into r.json as the R-side logLik, so that a
// difference in Sigma can be adjudicated: the higher likelihood is the better optimum. Needs the R file as argv[4].
if (process.argv[4]) {
  const r = JSON.parse(readFileSync(process.argv[4], 'utf8'));
  for (const d of inp.datasets) {
    const K = d.K, G = Array.from({ length: K }, () => Array(K).fill(NaN)), ok = [];
    for (let a = 0; a < K; a++) for (let b = a; b < K; b++) { const v = r[`${d.id}|mv|Sigma${a + 1}${b + 1}`]; G[a][b] = G[b][a] = v; ok.push(v); }
    if (ok.some((v) => typeof v !== 'number')) continue;
    const studies = d.rows.map((row) => { const y = row.y.map(nn), se = row.se.map(nn); return { y, se, V: se.map((a, i) => se.map((b, j) => (!Number.isFinite(a) || !Number.isFinite(b) ? NaN : i === j ? a * a : d.rw * a * b))) }; });
    try { r[`${d.id}|mv|logLik`] = -0.5 * M._replLogLik(studies, G, M._muGivenSigma(studies, G, K).mu); } catch (e) { /* leave absent */ }
  }
  writeFileSync(process.argv[4], JSON.stringify(r));
}
