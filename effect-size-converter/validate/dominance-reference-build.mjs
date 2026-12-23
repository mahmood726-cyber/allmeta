// Builds dominance-reference.json from the output of dominance-reference.R.
//   node dominance-reference-build.mjs out.txt
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node dominance-reference-build.mjs <R output>'); process.exit(1); }
const out = { provenance: { script: 'effect-size-converter/validate/dominance-reference.R', versions: null,
  note: 'sets: the two groups of values. cliff: effsize::cliff.delta calls; partition = the default algorithm, matrix = return.dm = TRUE, '
    + 'own = the definitions written out in base R (with A). vda: effsize::VD.A and the Wilcoxon statistic over n1 n2. cohen: effsize::cohen.d '
    + '(kind d, g = hedges.correction, glass = pooled FALSE). NA is null, NaN is "NaN", infinite values are "Inf" / "-Inf".' },
  sets: {}, cliff: [], vda: [], cohen: [] };
let done = false;
for (const f of files) for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
  const m = /^(ALMDOM[A-Z]+) ?(.*)$/.exec(line);
  if (!m) continue;
  if (m[1] === 'ALMDOMDONE') { done = true; continue; }
  const o = JSON.parse(m[2]);
  if (m[1] === 'ALMDOMINFO') out.provenance.versions = o;
  else if (m[1] === 'ALMDOMDATA') out.sets[o.set] = { x: [].concat(o.x), y: [].concat(o.y) };
  else if (m[1] === 'ALMDOMCALL') { const fn = o.fn; delete o.fn; (fn === 'cliff.delta' ? out.cliff : fn === 'VD.A' ? out.vda : out.cohen).push(o); }
}
if (!done || !out.provenance.versions) { console.error('incomplete R output'); process.exit(1); }
writeFileSync(join(dirname(fileURLToPath(import.meta.url)), 'dominance-reference.json'), JSON.stringify(out) + '\n');
console.log(`sets ${Object.keys(out.sets).length}, cliff ${out.cliff.length}, vda ${out.vda.length}, cohen ${out.cohen.length}`);
