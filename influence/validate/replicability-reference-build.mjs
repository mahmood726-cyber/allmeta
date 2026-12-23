// Builds replicability-reference.json from the output of replicability-reference.R (one or more parts).
//   node replicability-reference-build.mjs part1.txt part2.txt part3.txt
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node replicability-reference-build.mjs <R output> [...]'); process.exit(1); }
const out = { provenance: { script: 'influence/validate/replicability-reference.R', versions: null,
  note: 'sets: the data (te, se). calls: metarep(u, t, alternative) with r = its r-value, method = its label, worst = its worst-case studies, '
    + 'and own = the same from the definition in base R (in logarithms). umax: metarep(report.u.max = TRUE) with uL / uR, and own.uL / own.uR. '
    + 'common / cumax: the same with common.effect = TRUE, own = all subsets written out. A call R stopped on carries error. '
    + 'NA is null, NaN is "NaN", infinite values are "Inf" / "-Inf".' },
  sets: {}, calls: [], umax: [], common: [], cumax: [] };
let done = 0;
for (const f of files) for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
  const m = /^(ALMREP[A-Z]+) ?(.*)$/.exec(line);
  if (!m) continue;
  if (m[1] === 'ALMREPDONE') { done++; continue; }
  const o = JSON.parse(m[2]);
  if (m[1] === 'ALMREPINFO') out.provenance.versions = o;
  else if (m[1] === 'ALMREPDATA') out.sets[o.set] = { te: [].concat(o.te), se: [].concat(o.se) };
  else if (m[1] === 'ALMREPCALL') out.calls.push(o);
  else if (m[1] === 'ALMREPUMAX') out.umax.push(o);
  else if (m[1] === 'ALMREPCOMMON') out.common.push(o);
  else if (m[1] === 'ALMREPCUMAX') out.cumax.push(o);
}
if (done !== files.length || !out.provenance.versions) { console.error('incomplete R output'); process.exit(1); }
writeFileSync(join(dirname(fileURLToPath(import.meta.url)), 'replicability-reference.json'), JSON.stringify(out) + '\n');
console.log(`sets ${Object.keys(out.sets).length}, calls ${out.calls.length}, umax ${out.umax.length}, common ${out.common.length}, cumax ${out.cumax.length}`);
