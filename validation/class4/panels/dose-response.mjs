import { createRequire } from 'node:module';
import { load, put, save } from '../lib.mjs';
const req = createRequire(import.meta.url);
req('../../../shared/ma-core.js'); const D = req('../../../shared/dose-response.js');
const inp = load();
const q7 = (a, p) => { const s = a.slice().sort((x, y) => x - y), h = (s.length - 1) * p, lo = Math.floor(h); return lo + 1 >= s.length ? s[s.length - 1] : s[lo] + (h - lo) * (s[lo + 1] - s[lo]); };
const GRID = [];
for (const m of ['linear', 'quadratic', 'rcs3', 'rcs4']) {
  for (const me of ['reml', 'ml', 'fixed', 'mm']) GRID.push([m, 'gl', '2stage', me]);
  for (const me of ['reml', 'ml', 'fixed']) GRID.push([m, 'gl', '1stage', me]);
}
for (const m of ['linear', 'rcs3']) for (const pr of ['2stage', '1stage']) { GRID.push([m, 'h', pr, 'reml']); GRID.push([m, 'indep', pr, 'reml']); }
for (const d of inp.datasets) {
  const by = new Map();
  for (const r of d.rows) { if (!by.has(r.id)) by.set(r.id, { id: r.id, rows: [] }); by.get(r.id).rows.push(r); }
  const studies = [...by.values()];
  const doses = d.rows.map((r) => r.dose), grid = [Math.min(...doses), ...[0.1, 0.25, 0.5, 0.75, 0.9].map((p) => q7(doses, p)), Math.max(...doses)];
  for (const [model, cov, proc, method] of GRID) {
    const g = `${d.id}|${model}|${cov}|${proc}|${method}`;
    let r;
    try { r = D.fitDR(studies, { model: model.startsWith('rcs') ? 'rcs' : model, knots: model.startsWith('rcs') ? +model.slice(3) : undefined, covariance: cov, proc, method, mod: false }); } catch (e) { r = { ok: false, error: String(e) }; }
    put(`${g}|ok`, !!r.ok);
    if (!r.ok) { put(`${g}|refusal`, String(r.error).slice(0, 80)); continue; }
    r.coef.forEach((b, i) => put(`${g}|coef${i + 1}`, b));
    const n = r.coef.length;
    for (let i = 0; i < n; i++) for (let j = i; j < n; j++) put(`${g}|vcov${i + 1}_${j + 1}`, r.vcov[i][j]);
    if (r.Psi) for (let i = 0; i < n; i++) for (let j = i; j < n; j++) put(`${g}|Psi${i + 1}_${j + 1}`, r.Psi[i][j]);
    put(`${g}|logLik`, r.logLik);
    if (r.qtest) { r.qtest.Q.forEach((q, i) => put(`${g}|Q${i + 1}`, q)); r.qtest.p.forEach((p, i) => put(`${g}|Qp${i + 1}`, p)); }
    put(`${g}|wald`, r.wald && r.wald.chi2); if (r.waldNonlin) put(`${g}|waldNonlin`, r.waldNonlin.chi2);
    if (r.gof) { put(`${g}|gofD`, r.gof.D); put(`${g}|gofR2`, r.gof.R2); put(`${g}|gofR2adj`, r.gof.R2adj); }
    const p = r.predict(grid, grid[0]);
    p.forEach((x, i) => { put(`${g}|pred${i + 1}`, x.logRR); put(`${g}|predse${i + 1}`, x.se); });
  }
}
save();
