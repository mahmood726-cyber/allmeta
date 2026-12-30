// Builds combine-p-reference.json from the output of combine-p-reference.R.
//   node combine-p-reference-build.mjs combine-p-reference.out
import { readFileSync, writeFileSync } from 'node:fs';
const file = process.argv[2];
if (!file) { console.error('usage: node combine-p-reference-build.mjs <R output>'); process.exit(1); }
const out = { provenance: { script: 'p-curve/validate/combine-p-reference.R', versions: null,
  note: 'metap rows: [set, case, statistic, df, p, number of valid p, extra (critp, conservative p, or 1000 * pos + neg), warnings]; an R error is [set, case, {error}]. '
    + 'poolr rows: objects. table: rows of poolr::mvnlookup (rho, m2lp_1, m2lp_2, z_1, z_2, chisq1_1, chisq1_2, p_1, p_2). covx: the same covariances by nested integrate() in R.' },
  sets: [], cors: [], metap: [], two2one: [], poolr: [], tableInfo: null, table: [], covx: [] };
let end = false;
for (const line of readFileSync(file, 'utf8').split('\n')) {
  if (line === 'ALMEND') { end = true; continue; }
  const m = line.match(/^(ALM[A-Z0-9]+) (\{.*\})$/); if (!m) continue;
  const o = JSON.parse(m[2]);
  if (m[1] === 'ALMSET') out.sets.push(o);
  else if (m[1] === 'ALMCOR') out.cors.push(o);
  else if (m[1] === 'ALMMETAP') out.metap.push(o.error !== undefined ? [o.set, o.case, { error: o.error }] : [o.set, o.case, o.stat, o.df, o.p, o.nvalid, o.extra, o.warn || '']);
  else if (m[1] === 'ALMTWO') out.two2one.push(o);
  else if (m[1] === 'ALMPOOLR') { if (!o.warn) delete o.warn; out.poolr.push(o); }
  else if (m[1] === 'ALMTABLEINFO') out.tableInfo = o;
  else if (m[1] === 'ALMTABLE') out.table.push(o.row);
  else if (m[1] === 'ALMCOVX') out.covx.push(o);
  else if (m[1] === 'ALMVERSIONS') out.provenance.versions = o;
}
if (!end) throw Error('the R output is incomplete (no ALMEND)');
writeFileSync(new URL('./combine-p-reference.json', import.meta.url), JSON.stringify(out) + '\n');
console.log(`sets ${out.sets.length}, metap rows ${out.metap.length}, correlation sets ${out.cors.length}, poolr rows ${out.poolr.length}, table rows ${out.table.length}, covx ${out.covx.length}, bytes ${JSON.stringify(out).length}`);
