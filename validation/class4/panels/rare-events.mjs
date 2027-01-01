import { createRequire } from 'node:module';
import { load, put, save } from '../lib.mjs';
const G = createRequire(import.meta.url)('../../../shared/rare-events-glmm.js');
const inp = load();
for (const d of inp.datasets) for (const m of inp.models) {
  const rows = d.rows.map((r, i) => ({ label: 'S' + (i + 1), events_T: r.eT, n_T: r.nT, events_C: r.eC, n_C: r.nC }));
  let f = null; try { f = G.fitModel(m, rows); } catch (e) { f = null; }
  const ok = f && f.ok !== false, g = `${d.id}|${m}`;
  put(`${g}|theta`, ok ? f.theta : null); put(`${g}|se`, ok ? f.se_theta : null); put(`${g}|tau2`, ok ? f.tau2 : null);
  if (m === 'UM.RS') put(`${g}|sigma2`, ok ? f.sigma2 : null);
  put(`${g}|logLik`, ok && Number.isFinite(f.deviance) ? -f.deviance / 2 : null);
  put(`${g}|OR`, ok ? f.OR : null); put(`${g}|ORlo`, ok ? f.OR_lo : null); put(`${g}|ORhi`, ok ? f.OR_hi : null); put(`${g}|k`, ok ? f.k : null);
  if (!ok) put(`${g}|refusal`, f ? String(f.error || 'non-finite').slice(0, 60) : 'threw');
}
// independent exact check of CM.EL where the page reports tau2 ~ 0 (fixed-effect conditional exact likelihood): see panels/rare-events.R
for (const d of inp.datasets) {
  const rows = d.rows.map((r, i) => ({ label: 'S' + (i + 1), events_T: r.eT, n_T: r.nT, events_C: r.eC, n_C: r.nC }));
  let f = null; try { f = G.fitModel('CM.EL', rows); } catch (e) { f = null; }
  if (f && f.ok !== false && f.tau2 < 1e-4) { put(`${d.id}|CMELfe|theta`, f.theta); put(`${d.id}|CMELfe|se`, f.se_theta); }
}
save();
