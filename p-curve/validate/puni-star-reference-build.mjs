// Builds puni-star-reference.json from the output of puni-star-reference.R (one or several files, when the run was
// split with ALMPS_ONLY).   node puni-star-reference-build.mjs out1.txt [out2.txt ...]
import { readFileSync, writeFileSync } from 'node:fs';
const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node puni-star-reference-build.mjs <R output> [...]'); process.exit(1); }
const out = { provenance: { script: 'p-curve/validate/puni-star-reference.R', versions: null,
  note: 'r: puniform::puni_star(yi, vi, side, alpha, method = "ML") as shipped (ll = the log-likelihood at the estimates it returns). '
    + 'exact: independent maximisation of the same log-likelihood in R (nlminb from several starts, Newton steps on numDeriv derivatives; profile limits by uniroot at tolerance 1e-13 on growing brackets), with limits at 95% and 80%. '
    + 'points: the log-likelihood at fixed (d, tau2), side right, alpha 0.05. "Inf" marks a profile that never crosses the critical value.' },
  sets: [], r: [], exact: [], points: [] };
const tidy = (o) => { for (const k of Object.keys(o)) if (o[k] === 'Inf') o[k] = 'Inf'; return o; };
for (const file of files) {
  let done = false;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (line === 'ALMPSDONE') { done = true; continue; }
    const m = line.match(/^(ALMPS[A-Z]+) (\{.*\})$/); if (!m) continue;
    const o = JSON.parse(m[2]);
    if (m[1] === 'ALMPSDATA') { if (!out.sets.some((s) => s.set === o.set)) out.sets.push(o); }
    else if (m[1] === 'ALMPSR') { if (!o.warnings) delete o.warnings; out.r.push(tidy(o)); }
    else if (m[1] === 'ALMPSX') out.exact.push(tidy(o));
    else if (m[1] === 'ALMPSLL') out.points.push(o);
    else if (m[1] === 'ALMPSINFO') out.provenance.versions = o;
  }
  if (!done) throw Error(file + ': the R output is incomplete (no ALMPSDONE)');
}
writeFileSync(new URL('./puni-star-reference.json', import.meta.url), JSON.stringify(out) + '\n');
console.log(`sets ${out.sets.length}, puni_star rows ${out.r.length}, exact rows ${out.exact.length}, points ${out.points.length}, bytes ${JSON.stringify(out).length}`);
