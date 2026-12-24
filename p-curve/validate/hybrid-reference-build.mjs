// Builds hybrid-reference.json from the output of hybrid-reference.R (one or several files, when the run was split
// with ALMHY_ONLY).   node hybrid-reference-build.mjs out1.txt [out2.txt ...]
import { readFileSync, writeFileSync } from 'node:fs';
const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node hybrid-reference-build.mjs <R output> [...]'); process.exit(1); }
const out = { provenance: { script: 'p-curve/validate/hybrid-reference.R', versions: null,
  note: 'Every data set is analysed with side right as given and with side left after mirroring (yi -> -yi). '
    + 'ml, profile, two: puniform::hybrid() as shipped (default; control type = "profile"; control implementation = "two"); an R error is {error}. '
    + 'exact: independent maximisation of the log-likelihood in R with standard errors from the observed information and 95% profile limits. '
    + 'q: the hybrid estimating equations solved by uniroot at 1e-13 (the sum of q formed without cancellation: a q above 1/2 enters as its complement), the exact Irwin-Hall p-value, fixed-effect results; only where every conventional study is significant.' },
  sets: [], ml: [], profile: [], two: [], exact: [], q: [] };
const where = { ALMHYML: 'ml', ALMHYPROF: 'profile', ALMHYTWO: 'two', ALMHYX: 'exact', ALMHYQ: 'q' };
for (const file of files) {
  let done = false;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (line === 'ALMHYDONE') { done = true; continue; }
    const m = line.match(/^(ALMHY[A-Z]+) (\{.*\})$/); if (!m) continue;
    const o = JSON.parse(m[2]);
    if (o.warnings === '') delete o.warnings;
    if (m[1] === 'ALMHYDATA') { if (!out.sets.some((s) => s.set === o.set)) out.sets.push(o); }
    else if (m[1] === 'ALMHYINFO') out.provenance.versions = o;
    else if (where[m[1]]) out[where[m[1]]].push(o);
  }
  if (!done) throw Error(file + ': the R output is incomplete (no ALMHYDONE)');
}
writeFileSync(new URL('./hybrid-reference.json', import.meta.url), JSON.stringify(out) + '\n');
console.log(`sets ${out.sets.length}, ml ${out.ml.length}, profile ${out.profile.length}, two ${out.two.length}, exact ${out.exact.length}, q ${out.q.length}, bytes ${JSON.stringify(out).length}`);
