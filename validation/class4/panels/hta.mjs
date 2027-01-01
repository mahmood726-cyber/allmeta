import { createRequire } from 'node:module';
import { load, put, save } from '../lib.mjs';
const { MetaAnalysisMethods } = createRequire(import.meta.url)('../../../HTA/src/engine/metaMethods.js');
const inp = load();
for (const d of inp.datasets) {
  const studies = d.y.map((y, i) => ({ effect: y, se: d.se[i] }));
  for (const method of ['DL', 'REML', 'PM', 'EB']) for (const hk of [false, true]) {
    const g = `${d.id}|${method}|${hk ? 'adhoc' : 'z'}`;
    let r = null;
    try { r = new MetaAnalysisMethods({ autoHKSJ: false, useHKSJ: hk, method, predictionInterval: true }).calculatePooledEffect(studies, { method, useHKSJ: hk }); } catch (e) { r = null; }
    put(`${g}|tau2`, r && r.heterogeneity.tauSquared); put(`${g}|mu`, r && r.random.effect); put(`${g}|se`, r && r.random.se);
    put(`${g}|ciLo`, r && r.random.ci_lower); put(`${g}|ciHi`, r && r.random.ci_upper); put(`${g}|p`, r && r.random.pValue);
    put(`${g}|muFE`, r && r.fixed.effect); put(`${g}|seFE`, r && r.fixed.se);
    put(`${g}|Q`, r && r.heterogeneity.Q); put(`${g}|pQ`, r && r.heterogeneity.pValueQ); put(`${g}|I2Q`, r && r.heterogeneity.I2); put(`${g}|H2`, r && r.heterogeneity.H2);
    put(`${g}|piLo`, r && r.heterogeneity.predictionInterval && r.heterogeneity.predictionInterval.lower);
    put(`${g}|piHi`, r && r.heterogeneity.predictionInterval && r.heterogeneity.predictionInterval.upper);
    if (method === 'DL') put(`${g}|I2meta`, r && r.heterogeneity.I2);
    put(`${g}|wRE1`, r && r.weights.random[0]);
  }
}
save();
