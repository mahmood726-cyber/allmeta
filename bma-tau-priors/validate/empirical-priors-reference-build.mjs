// Builds empirical-priors-reference.json from the output of empirical-priors-reference.R (part 0 = tables, parts 1 to 3 = posteriors).
//   node empirical-priors-reference-build.mjs part0.txt part1.txt part2.txt part3.txt part4_*.txt
// (part 4 = the Rhodes fits of bayesmeta with rel.tol.integrate = 1e-6, one file per data set)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node empirical-priors-reference-build.mjs <R output> [...]'); process.exit(1); }
const out = { provenance: { script: 'bma-tau-priors/validate/empirical-priors-reference.R', versions: null,
  note: 'turner / rhodes: every setting of bayesmeta::TurnerEtAlPrior / RhodesEtAlPrior (tau2 and tau = location and scale of log tau^2 and log tau; '
    + 'd, logd, p at levels.taus; q at levels.ps). fits: bayesmeta(y, sqrt(v), tau.prior = dprior) as bm.* (summary with shortest intervals, q = 2.5%, 50%, 97.5%), '
    + 'and own = the same posterior by adaptive quadrature in base R. A call R stopped on carries error / bm.error. rhodes_tol: the Rhodes fits again with bayesmeta(rel.tol.integrate = 1e-6). NA is null, infinite values are "Inf".' },
  levels: null, turner: [], rhodes: [], fits: [], rhodes_tol: [] };
let done = 0;
for (const f of files) for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
  const m = /^(ALMEP[A-Z]+) ?(.*)$/.exec(line);
  if (!m) continue;
  if (m[1] === 'ALMEPDONE') { done++; continue; }
  const o = JSON.parse(m[2]);
  if (m[1] === 'ALMEPINFO') { if (o.part === 0 || !out.provenance.versions) out.provenance.versions = { R: o.R, bayesmeta: o.bayesmeta }; }
  else if (m[1] === 'ALMEPLEVELS') out.levels = o;
  else if (m[1] === 'ALMEPTURNER') out.turner.push(o);
  else if (m[1] === 'ALMEPRHODES') out.rhodes.push(o);
  else if (m[1] === 'ALMEPFIT') out.fits.push(o);
  else if (m[1] === 'ALMEPTOL') out.rhodes_tol.push(o);
}
if (done !== files.length || !out.provenance.versions || !out.levels) { console.error('incomplete R output'); process.exit(1); }
writeFileSync(join(dirname(fileURLToPath(import.meta.url)), 'empirical-priors-reference.json'), JSON.stringify(out) + '\n');
console.log(`turner ${out.turner.length}, rhodes ${out.rhodes.length}, fits ${out.fits.length}, rhodes_tol ${out.rhodes_tol.length}`);
