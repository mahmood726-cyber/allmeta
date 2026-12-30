// Builds het-convert-reference.json from the output of het-convert-reference.R.
//   node het-convert-reference-build.mjs out.txt
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node het-convert-reference-build.mjs <R output>'); process.exit(1); }
const out = { provenance: { script: 'heterogeneity/validate/het-convert-reference.R', versions: null,
  note: 'calls: heterometa::higgins (args, r = its first row of H and I2) and the same from the formulas in base R (own). quirks: how unusual '
    + 'arguments are read. vector: I2 given as c(0.5, 50). NA is null, NaN is "NaN", infinite values are "Inf" / "-Inf".' },
  calls: [], quirks: [], vector: null };
let done = false;
for (const f of files) for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
  const m = /^(ALMHC[A-Z]+) ?(.*)$/.exec(line);
  if (!m) continue;
  if (m[1] === 'ALMHCDONE') { done = true; continue; }
  const o = JSON.parse(m[2]);
  if (m[1] === 'ALMHCINFO') out.provenance.versions = o;
  else if (m[1] === 'ALMHCCALL') out.calls.push(o);
  else if (m[1] === 'ALMHCQUIRK') out.quirks.push(o);
  else if (m[1] === 'ALMHCVECTOR') out.vector = o;
}
if (!done || !out.provenance.versions || !out.vector) { console.error('incomplete R output'); process.exit(1); }
writeFileSync(join(dirname(fileURLToPath(import.meta.url)), 'het-convert-reference.json'), JSON.stringify(out) + '\n');
console.log(`calls ${out.calls.length}, quirks ${out.quirks.length}`);
