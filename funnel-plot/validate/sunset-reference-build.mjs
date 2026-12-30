// Builds sunset-reference.json from the output of sunset-reference.R.
//   node sunset-reference-build.mjs out.txt
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const f = process.argv[2];
if (!f) { console.error('give the R output file'); process.exit(2); }
const txt = fs.readFileSync(f, 'utf8');
if (!/^ALMSUNDONE$/m.test(txt)) { console.error('no ALMSUNDONE line, the R run did not finish'); process.exit(1); }
let versions = null; const cases = [];
for (const line of txt.split(/\r?\n/)) {
  const m = /^(ALMSUN[A-Z]+) (.*)$/.exec(line); if (!m) continue;
  const o = JSON.parse(m[2]);
  if (m[1] === 'ALMSUNINFO') versions = o; else if (m[1] === 'ALMSUNCASE') { const arr = (v) => (Array.isArray(v) ? v : [v]);          // R prints a vector of length one as a scalar
    for (const k of ['es', 'se', 'band.start', 'band.end', 'band.label']) if (o[k] !== undefined) o[k] = arr(o[k]);
    for (const w of ['own', 'own.tight']) if (o[w] && o[w].power !== undefined) o[w].power = arr(o[w].power);
    if (o.warnings !== undefined) o.warnings = arr(o.warnings);
    cases.push(o); }
}
if (!versions || !cases.length) { console.error('incomplete R output'); process.exit(1); }
const body = '{\n"generator": "funnel-plot/validate/sunset-reference.R",\n"versions": ' + JSON.stringify(versions) + ',\n'
  + '"note": "Per call of metaviz::viz_sunset(data.frame(es, se), ...): caption = the text under the plot as R builds it; band.start / band.end / band.label = the nine power bands (y positions); xlim, ylim, sig.x, sig.y = axis limits and the first six corner points of the significance contours; built = ok when the plot also draws. summary, summary.se, tau2 = metafor::rma.uni with the method. summary.tight, tau2.tight, own.tight = the same with tau2 iterated to convergence (random-effects methods, no true effect given). own = the same quantities at full precision (power per study, median, E, O, c2, two-sided p.tes as metaviz, one-sided p.excess, R index, d33, d66, and the standard errors at which power is 10, 20, 30, 40, 60, 70, 80, 90%). error = the message R stopped with. NA is null.",\n'
  + '"cases": [\n' + cases.map((c) => JSON.stringify(c)).join(',\n') + '\n]\n}\n';
fs.writeFileSync(path.join(here, 'sunset-reference.json'), body);
console.log('cases', cases.length, 'errors', cases.filter((c) => c.error).length, 'bytes', body.length);
