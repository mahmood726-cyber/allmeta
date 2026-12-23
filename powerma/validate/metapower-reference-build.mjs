// Builds metapower-reference.json from the output of metapower-reference.R (one or several files, e.g. one per ALMMP_PART).
// node metapower-reference-build.mjs out1.txt [out2.txt ...]
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node metapower-reference-build.mjs <R output> [...]'); process.exit(2); }
let info = null, done = 0; const calls = [], cdf = [], sims = [];
for (const f of files) for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
  if (line.startsWith('ALMMPDONE')) { done++; continue; }
  const m = /^(ALMMP[A-Z]+) (.*)$/.exec(line); if (!m) continue;
  const o = JSON.parse(m[2]);
  if (m[1] === 'ALMMPINFO') info = o; else if (m[1] === 'ALMMPCALL') calls.push(o); else if (m[1] === 'ALMMPCDF') cdf.push(o); else if (m[1] === 'ALMMPSIM') sims.push(o);
}
if (done !== files.length) { console.error(`only ${done} of ${files.length} files ended with ALMMPDONE`); process.exit(1); }
if (!info) { console.error('no ALMMPINFO line'); process.exit(1); }
const key = (o) => JSON.stringify([o.fn, o.es_type, o.effect_size ?? o.effect_sizes ?? o.con_table, o.study_size, o.k, o.i2, o.test_type ?? '', o.p]);
calls.sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
cdf.sort((a, b) => a.k - b.k || a.ncp - b.ncp || a.i2 - b.i2);
const text = JSON.stringify({ source: 'powerma/validate/metapower-reference.R', info, calls, cdf, sims });   // "NaN" stays a string
writeFileSync(join(here, 'metapower-reference.json'), text + '\n');
console.log(`${calls.length} calls, ${cdf.length} distribution-function points, ${sims.length} simulations, ${(text.length / 1024).toFixed(0)} kB`);
