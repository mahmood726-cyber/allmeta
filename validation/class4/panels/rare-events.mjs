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
  put(`${g}|OR`, ok ? f.OR : null); put(`${g}|ORlo`, ok ? f.OR_lo : null); put(`${g}|ORhi`, ok ? f.OR_hi : null); put(`${g}|k`, ok ? f.k : null);
  if (!ok) put(`${g}|refusal`, f ? String(f.error || 'non-finite').slice(0, 60) : 'threw');
}
// independent exact check of CM.EL where the page reports tau2 ~ 0 (fixed-effect conditional exact likelihood): see panels/rare-events.R
for (const d of inp.datasets) {
  const rows = d.rows.map((r, i) => ({ label: 'S' + (i + 1), events_T: r.eT, n_T: r.nT, events_C: r.eC, n_C: r.nC }));
  let f = null; try { f = G.fitModel('CM.EL', rows); } catch (e) { f = null; }
  if (f && f.ok !== false && f.tau2 < 1e-4) { put(`${d.id}|CMELfe|theta`, f.theta); put(`${d.id}|CMELfe|se`, f.se_theta); }
}
// adjudication of CM.EL where R and the page disagree: evaluate the page's own CM.EL objective (-log-likelihood, metafor
// parameterisation) at the page's optimum and at R's reported optimum. The page must not be worse (R's value must not be lower).
import { readFileSync } from 'node:fs';
const rj = process.argv[4] ? JSON.parse(readFileSync(process.argv[4], 'utf8')) : {};
for (const d of inp.datasets) {
  const rows = d.rows.map((r, i) => ({ label: 'S' + (i + 1), events_T: r.eT, n_T: r.nT, events_C: r.eC, n_C: r.nC }));
  const th = rj[`${d.id}|CM.EL|theta`], t2 = rj[`${d.id}|CM.EL|tau2`];
  let f = null; try { f = G.fitModel('CM.EL', rows); } catch (e) { f = null; }
  if (th == null || t2 == null || !f || f.ok === false) continue;
  const oR = G.objective('CM.EL', rows, [th, t2 > 0 ? Math.log(t2) : null]);
  const oP = G.objective('CM.EL', rows, [f.theta, f.tau2 > 1e-12 ? Math.log(f.tau2) : null]);
  console.error(`CM.EL objective ${d.id}: page ${oP} at page optimum; ${oR} at R optimum (R-page = ${oR - oP})`);
  put(`${d.id}|CM.EL|pageObjNotWorse`, oP <= oR + 1e-8 ? 1 : 0);
}
save();
