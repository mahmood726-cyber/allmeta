// Export calculations and the panel's R code for an offline check using only the bundled fixture.
// node multilevel-ma/validate/vcalc-check.mjs .repair-vcalc.json
// Rscript multilevel-ma/validate/vcalc-check.R .repair-vcalc.json
import { readFileSync, writeFileSync } from 'node:fs';
import V from '../vcalc.js';
import E from '../che-engine.js';
const ref = JSON.parse(readFileSync(new URL('vcalc-reference.json', import.meta.url), 'utf8'));
const rowsOf = c => c.data.study.map((cluster, i) => ({ cluster, y: c.data.yi[i], v: c.data.vi[i],
  ...Object.fromEntries(V.FIELDS.filter(f => c.data[f]).map(f => [f, c.data[f][i]])) }));
const corr = r => r?.names ? { names: r.names, matrix: r.names.map((_, i) => r.names.map((__, j) => r.matrix[j * r.names.length + i])) } : r;
const optsOf = c => ({ nearpd: c.nearpd, phi: c.phi,
  rhoWithin: c.data.obs ? corr(c.data.type ? c.rho[0] : c.rho) : undefined,
  rhoBetween: c.data.type ? corr(c.data.obs ? c.rho[1] : c.rho) : undefined });
const checks = [];
function record(id, rows, res, opts) {
  const fit = opts ? E.fit(rows, { ...opts, V: res.V }) : null;
  checks.push({ id, code: V.rCode(rows, res, opts), V: res.V, R: res.R,
    blocks: res.clusters.map(c => ({ idx: c.idx, eigenMin: c.repaired ? c.eigenMinAfter : c.eigenMin })), fit });
}
for (const c of ref.cases) {
  if (/group with itself|negative phi with half/.test(c.id)) continue;
  const rows = rowsOf(c), res = V.build(rows, optsOf(c));
  record(c.id, rows, res, null);
  if (res.usable) for (const f of ref.fits.filter(f => f.id === c.id)) {
    record(`${c.id}: ${f.model} ${f.method}`, rows, res, { model: f.model, method: f.method, level: 0.95 });
  }
  if (c.id === 'multi-arm: shared control only') for (const level of [0.9, 0.99]) {
    record(`${c.id}: level ${level}`, rows, res, { model: 'CHE', method: 'REML', level });
  }
}
for (const c of ref.impute) {
  const rows = rowsOf(c);
  if (!c.subgroup) rows.forEach(r => delete r.subgroup);
  const res = V.impute(rows, { r: c.args.r, ar1: c.args.ar1, smooth: !!c.args.smooth_vi });
  record(c.id, rows, res, null);
  if (res.usable) for (const model of ['CHE', 'CE']) for (const method of ['REML', 'ML']) {
    record(`${c.id}: ${model} ${method}`, rows, res, { model, method, level: 0.95 });
  }
}
const tinyP = [['a', 3], ['a', 3.1], ['b', 2.9], ['b', 3], ['c', 3.05], ['c', 2.95], ['d', 3], ['d', 3.02]]
  .map(([cluster, y], obs) => ({ cluster, y, obs, v: 0.01 }));
record('simulated underflowing p-value', tinyP, V.build(tinyP, { rhoWithin: 0.6 }), { model: 'CHE', method: 'REML', level: 0.95 });
writeFileSync(process.argv[2], JSON.stringify(checks));
console.log(`Exported ${checks.length} R checks, including ${checks.filter(c => c.fit).length} fits.`);
