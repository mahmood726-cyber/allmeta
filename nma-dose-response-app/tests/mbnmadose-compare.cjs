'use strict';
// Compares the page's own engine with the stored R references (fixtures/mbnmadose-<dataset>-<part>.json).
// Every row: one agent x dose contrast versus placebo for one model.
const fs = require('node:fs'); const path = require('node:path');
const { runPage } = require('./mbnmadose-page-run.cjs');
const FIX = path.join(__dirname, 'fixtures');
const DATASETS = ['sample13', 'sim1', 'sim2'];
const load = (ds, part) => JSON.parse(fs.readFileSync(path.join(FIX, `mbnmadose-${ds}-${part}.json`), 'utf8'));
function rowsFor(page, refContrast, key) {
  const rows = [];
  for (const a of Object.keys(page)) for (const x of Object.keys(page[a])) {
    const ref = refContrast[a][x] !== undefined ? refContrast[a][x] : refContrast[a][String(Number(x))];
    rows.push({ agent: a, dose: Number(x), page: page[a][x], ref });
  }
  return rows;
}
// profile weighted SSE (study offsets profiled out) of an Emax parameter set: the quantity the independent R search minimises.
// Used only to ask which of two parameter sets fits the arm data better.
function profileSse(rows, par) {
  const byStudy = new Map(); let sse = 0;
  rows.forEach(r => { const w = 1 / (r.se * r.se); const p = par[r.treatment]; const f = p ? p.emax * r.dose / (p.ed50 + r.dose) : 0; const g = byStudy.get(r.study) || { sw: 0, swr: 0, items: [] }; g.sw += w; g.swr += w * (r.effect - f); g.items.push({ w, res: r.effect - f }); byStudy.set(r.study, g); });
  byStudy.forEach(g => { const mu = g.swr / g.sw; g.items.forEach(i => { sse += i.w * (i.res - mu) ** 2; }); });
  return sse;
}
async function compareDataset(ds) {
  const L = load(ds, 'loglinear'), F = load(ds, 'fp'), E = load(ds, 'emax');
  const csv = L.csv; const out = { ds, versions: L.versions, mcmc: L.mcmc };
  const pl = await runPage(csv, 'log_linear'), pf = await runPage(csv, 'fp'), pe = await runPage(csv, 'emax');
  out.loglinear = { vsIndep: rowsFor(pl.contrast, L.loglinear.indep.contrast), vsMbnma: rowsFor(pl.contrast, Object.fromEntries(Object.entries(L.loglinear.mbnma.contrast).map(([a, o]) => [a, Object.fromEntries(Object.entries(o).map(([x, s]) => [x, s]))]))) };
  out.fp = { pagePowers: pf.powers, vsIndepPageStyle: rowsFor(pf.contrast, F.fp.indep_page_style.contrast), vsIndepConstrained: rowsFor(pf.contrast, F.fp.indep_constrained.contrast), mbnma: F.fp.mbnma };
  if (F.fp.mbnma && F.fp.mbnma.contrast) {
    out.fp.vsMbnma = rowsFor(pf.contrast, F.fp.mbnma.contrast);
    out.fp.mbnmaVsIndepConstrained = rowsFor(Object.fromEntries(Object.entries(F.fp.mbnma.contrast).map(([a, o]) => [a, Object.fromEntries(Object.entries(o).map(([x, s]) => [x, s.mean]))])), F.fp.indep_constrained.contrast)
      .map(r => ({ ...r, mcse: F.fp.mbnma.contrast[r.agent][String(r.dose)].mcse, sd: F.fp.mbnma.contrast[r.agent][String(r.dose)].sd }));
  }
  out.emaxPage = { params: pe.emaxPar, sse: profileSse(pe.rows, pe.emaxPar), indepSse: E.emax.indep.sse };
  out.emax = { vsIndep: rowsFor(pe.contrast, E.emax.indep.contrast), vsMbnma: rowsFor(pe.contrast, E.emax.mbnma.contrast), indepParams: E.emax.indep, mbnmaParams: E.emax.mbnma.params };
  // MBNMAdose rows carry {mean, sd, mcse}: attach them
  const att = (rows, cont) => rows.map(r => { const s = cont[r.agent][String(r.dose)]; return { agent: r.agent, dose: r.dose, page: r.page, ref: s.mean, sd: s.sd, mcse: s.mcse, q025: s.q025, q975: s.q975, ess: s.ess }; });
  out.loglinear.vsMbnma = att(out.loglinear.vsMbnma.map(r => ({ ...r, ref: 0 })), L.loglinear.mbnma.contrast);
  if (out.fp.vsMbnma) out.fp.vsMbnma = att(out.fp.vsMbnma.map(r => ({ ...r, ref: 0 })), F.fp.mbnma.contrast);
  out.emax.vsMbnma = att(out.emax.vsMbnma.map(r => ({ ...r, ref: 0 })), E.emax.mbnma.contrast);
  return out;
}
const maxAbs = rows => Math.max(...rows.map(r => Math.abs(r.page - r.ref)));
const maxRel = rows => Math.max(...rows.map(r => Math.abs(r.page - r.ref) / Math.max(1, Math.abs(r.ref))));
const maxSd = rows => Math.max(...rows.map(r => Math.abs(r.page - r.ref) / r.sd));
const maxMcse = rows => Math.max(...rows.map(r => Math.abs(r.page - r.ref) / r.mcse));
module.exports = { profileSse, compareDataset, DATASETS, load, maxAbs, maxRel, maxSd, maxMcse };
