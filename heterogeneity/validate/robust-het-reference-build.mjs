// Builds robust-het-reference.json from the output of robust-het-reference.R (one file, or one per part).
//   node robust-het-reference-build.mjs out1.txt out2.txt out3.txt out4.txt
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node robust-het-reference-build.mjs <R output> ...'); process.exit(1); }
const out = { provenance: { script: 'heterogeneity/validate/robust-het-reference.R', versions: null,
  note: 'sets: estimates y and variances s2. base: altmeta::metahet.base (altmeta) and the same quantities at full precision in base R (exact). '
    + 'median: the smoothed median equation of altmeta solved tightly, beside the weighted median. p: p-values from 20,000 simulations in R. '
    + 'enumerated: percentile limits (quantile type 7) over all k^k resamples, k <= 6. boot: 20,000 resamples, quantiles at 0.018/0.032 and 0.968/0.982 '
    + '(the band a 10,000-resample limit must fall in) and at 0.025/0.975. metahet: altmeta::metahet with set.seed(1234), n.resam = 1000. '
    + 'NA is null, NaN is "NaN", infinite values are "Inf" / "-Inf".' },
  sets: {}, base: [], median: [], p: [], enumerated: [], boot: [], metahet: [] };
let done = 0;
for (const f of files) for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
  const m = /^(ALMRH[A-Z]+) ?(.*)$/.exec(line);
  if (!m) continue;
  if (m[1] === 'ALMRHDONE') { done++; continue; }
  const o = JSON.parse(m[2]);
  if (m[1] === 'ALMRHINFO') { delete o.part; out.provenance.versions = o; }
  else if (m[1] === 'ALMRHDATA') out.sets[o.set] = { y: [].concat(o.y), s2: [].concat(o.s2) };
  else if (m[1] === 'ALMRHBASE') out.base.push(o);
  else if (m[1] === 'ALMRHMED') out.median.push(o);
  else if (m[1] === 'ALMRHP') out.p.push(o);
  else if (m[1] === 'ALMRHENUM') out.enumerated.push(o);
  else if (m[1] === 'ALMRHBOOT') out.boot.push(o);
  else if (m[1] === 'ALMRHMETAHET') out.metahet.push(o);
}
if (done !== files.length || !out.provenance.versions || !out.base.length || !out.p.length || !out.enumerated.length || !out.boot.length || !out.metahet.length) { console.error('incomplete R output'); process.exit(1); }
writeFileSync(join(dirname(fileURLToPath(import.meta.url)), 'robust-het-reference.json'), JSON.stringify(out) + '\n');
console.log(`sets ${Object.keys(out.sets).length}, base ${out.base.length}, p ${out.p.length}, enumerated ${out.enumerated.length}, boot ${out.boot.length}, metahet ${out.metahet.length}`);
