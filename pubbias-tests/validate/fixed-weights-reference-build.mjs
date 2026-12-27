// Builds fixed-weights-reference.json from the printed output of fixed-weights-reference.R (one or more runs, each
// restricted to some data sets with ALMFW_ONLY):  node fixed-weights-reference-build.mjs out1.txt [out2.txt ...]
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const out = { provenance: { script: 'pubbias-tests/validate/fixed-weights-reference.R',
  note: 'sel: metafor::selmodel(type = "stepfun", steps, delta) as shipped. opt: the same log-likelihood written out in R and maximised directly (nlminb from several starts, then Newton steps with numDeriv derivatives). weightr: weightr::weightfunct(weights = ) from its CRAN source (one-sided p-values, selection favouring positive effects). ml: the model without selection. probe: unusual weight vectors given to selmodel.' },
  data: {}, scenarios: {}, ml: [], sel: [], opt: [], weightr: [], probe: [] };
const inf = (v) => (v === 'Inf' ? Infinity : v === '-Inf' ? -Infinity : v);
const fix = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Array.isArray(v) ? v.map(inf) : inf(v)]));
const seen = new Set();
let probeFile = null;                        // probes are taken from the first file that has any (pass the newest run first)
for (const f of process.argv.slice(2)) {
  let done = false;
  for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^(ALMFW[A-Z]+) (.*)$/); if (!m) continue;
    const tag = m[1], o = fix(JSON.parse(m[2]));
    if (tag === 'ALMFWDONE') { done = true; continue; }
    if (tag === 'ALMFWINFO') { out.provenance.versions = o; continue; }
    if (tag === 'ALMFWDATA') { if (o.yi && o.yi.length) out.data[o.set] = { yi: o.yi, vi: o.vi }; continue; }
    if (tag === 'ALMFWSCEN') { out.scenarios[o.scenario] = { steps: o.steps, delta: o.delta }; continue; }
    if (tag === 'ALMFWPROBE') { if (probeFile === null) probeFile = f; if (probeFile !== f) continue; }
    const key = tag + JSON.stringify([o.set, o.ee, o.scenario, o.alt, o.probe]);
    if (seen.has(key)) continue; seen.add(key);
    ({ ALMFWML: out.ml, ALMFWSEL: out.sel, ALMFWOPT: out.opt, ALMFWWEIGHTR: out.weightr, ALMFWPROBE: out.probe })[tag].push(o);
  }
  if (!done) throw new Error(f + ': the R output is incomplete (no ALMFWDONE line).');
}
const file = join(dirname(fileURLToPath(import.meta.url)), 'fixed-weights-reference.json');
writeFileSync(file, JSON.stringify(out) + '\n');
console.log(`${Object.keys(out.data).length} data sets, ${Object.keys(out.scenarios).length} weight sets, ${out.sel.length} selmodel fits, ${out.opt.length} direct maximisations, ${out.weightr.length} weightr fits, ${out.probe.length} probes -> ${file}`);
