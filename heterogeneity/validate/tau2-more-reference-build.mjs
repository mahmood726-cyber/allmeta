// Builds tau2-more-reference.json from the output of tau2-more-reference.R.
//   node tau2-more-reference-build.mjs out.txt
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node tau2-more-reference-build.mjs <R output>'); process.exit(1); }
const out = { provenance: { script: 'heterogeneity/validate/tau2-more-reference.R', versions: null,
  note: 'fits: metafor::rma() per data set, method and (for GENQ, GENQM) weights; control "default" is what a user gets, '
    + '"tight" uses threshold 1e-13, maxiter 1e5, tol 1e-13 and a tau2.max that covers the data. An R error is {error}.' },
  sets: [], fits: [], extra: [] };
let done = false;
for (const f of files) for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
  const m = /^(ALMT2M[A-Z]+) (.*)$/.exec(line);
  if (!m) continue;
  const o = JSON.parse(m[2]);
  if (m[1] === 'ALMT2MINFO') out.provenance.versions = o;
  else if (m[1] === 'ALMT2MDATA') out.sets.push({ set: o.set, yi: [].concat(o.yi), vi: [].concat(o.vi) });
  else if (m[1] === 'ALMT2MFIT') out.fits.push(o);
  else if (m[1] === 'ALMT2MX') out.extra.push(o);
  else if (m[1] === 'ALMT2MDONE') done = true;
}
if (!done || !out.provenance.versions) { console.error('incomplete R output'); process.exit(1); }
const target = join(dirname(fileURLToPath(import.meta.url)), 'tau2-more-reference.json');
writeFileSync(target, JSON.stringify(out) + '\n');
console.log(`sets ${out.sets.length}, fits ${out.fits.length}, errors ${out.fits.filter((x) => x.error).length}, warnings ${out.fits.filter((x) => x.warning).length}`);
