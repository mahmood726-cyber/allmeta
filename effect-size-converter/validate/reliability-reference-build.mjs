// Builds reliability-reference.json from the printed output of reliability-reference.R:  node reliability-reference-build.mjs out.txt
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const out = { provenance: { script: 'effect-size-converter/validate/reliability-reference.R',
  note: 'es: metafor::escalc(measure, ai, mi, ni) with summary() intervals. fit: rma() on it and predict() with the back-transformation; pitlb/pitub are the prediction limits with the t distribution on k - 1 degrees of freedom, computed in R from the fit. probe: inputs without a valid variance.' },
  data: {}, es: [], fit: [], probe: [] };
const inf = (v) => (v === 'Inf' ? Infinity : v === '-Inf' ? -Infinity : v);
let done = false;
for (const line of readFileSync(process.argv[2], 'utf8').split(/\r?\n/)) {
  const m = line.match(/^(ALMREL[A-Z]+) (.*)$/); if (!m) continue;
  const o = Object.fromEntries(Object.entries(JSON.parse(m[2])).map(([k, v]) => [k, Array.isArray(v) ? v.map(inf) : inf(v)]));
  if (m[1] === 'ALMRELDONE') done = true;
  else if (m[1] === 'ALMRELINFO') out.provenance.versions = o;
  else if (m[1] === 'ALMRELDATA') out.data[o.set] = { ai: [].concat(o.ai), mi: [].concat(o.mi), ni: [].concat(o.ni) };
  else ({ ALMRELES: out.es, ALMRELFIT: out.fit, ALMRELPROBE: out.probe })[m[1]].push(o);
}
if (!done) throw new Error('The R output is incomplete (no ALMRELDONE line).');
const file = join(dirname(fileURLToPath(import.meta.url)), 'reliability-reference.json');
writeFileSync(file, JSON.stringify(out) + '\n');
console.log(`${Object.keys(out.data).length} data sets, ${out.es.length} escalc calls, ${out.fit.length} fits, ${out.probe.length} probes -> ${file}`);
