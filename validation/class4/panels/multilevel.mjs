import { createRequire } from 'node:module';
import { load, put, save } from '../lib.mjs';
const req = createRequire(import.meta.url);
const ML = req('../../../shared/multilevel-reml.js'), CHE = req('../../../multilevel-ma/che-engine.js');
const inp = load();
for (const d of inp.datasets) {
  const nC = new Set(d.rows.map((r) => r.cluster)).size, multi = d.rows.length > nC;
  // 1) shared/multilevel-reml.js: three-level REML, rma.mv(yi, vi, random = ~ 1 | cluster/id)
  {
    const g = `${d.id}|ML`; let f = null; try { f = ML.fit(d.rows); } catch (e) { f = null; }
    const ident = multi && nC > 1;   // both variance components identified only with repeated rows in several clusters
    put(`${g}|mu`, f && f.mu); put(`${g}|se`, f && f.se); put(`${g}|logLik`, f && f.logLik);
    if (ident) { put(`${g}|s2between`, f && f.sigma2Between); put(`${g}|s2within`, f && f.sigma2Within); }
    else put(`${g}|s2total`, f && f.sigma2Between + f.sigma2Within);
  }
  // 2) che-engine.js: CHE / CE working models with CR2, rma.mv(yi, V = vcalc(rho)) + clubSandwich
  for (const rho of inp.rhos) for (const model of ['CHE', 'CE']) {
    if (model === 'CHE' && !multi) continue;
    const g = `${d.id}|${model}|rho${rho}`; let f = null;
    try { f = CHE.fit(d.rows, { rho, model, method: 'REML' }); } catch (e) { f = null; }
    put(`${g}|mu`, f && f.mu); put(`${g}|logLik`, f && f.logLik);
    put(`${g}|tau2`, f && f.tau2); if (model === 'CHE') put(`${g}|omega2`, f && f.omega2);
    put(`${g}|seModel`, f && f.modelBased.se); put(`${g}|seCR2`, f && f.cr2.se); put(`${g}|dfCR2`, f && f.cr2.df); put(`${g}|seCR1`, f && f.cr1.se);
  }
}
save();
