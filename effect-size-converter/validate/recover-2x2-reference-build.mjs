// Builds recover-2x2-reference.json from the output of recover-2x2-reference.R.
//   node recover-2x2-reference-build.mjs out.txt
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node recover-2x2-reference-build.mjs <R output>'); process.exit(1); }
const out = { provenance: { script: 'effect-size-converter/validate/recover-2x2-reference.R', versions: null,
  note: 'tables/stats: the known tables and their statistics. conv: metafor::conv.2x2 calls (arguments and result; NA is null, NaN is "NaN"). '
    + 'raw: estimraw::estim_raw calls (without e1: s1*/s2* or a..d hold point, minimum, maximum; with e1: the solution rows; none = the "No raw data" message). '
    + 'enumerated: every whole-number table that prints as the reported estimate and interval, by enumeration in base R.' },
  tables: [], stats: [], conv: [], raw: [], enumerated: [] };
let done = false;
const arr = (o, keys) => { for (const k of keys) if (o[k] !== undefined && o[k] !== null && !Array.isArray(o[k])) o[k] = [o[k]]; return o; };
for (const f of files) for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
  const m = /^(ALMR22[A-Z]+) (.*)$/.exec(line);
  if (!m) continue;
  const o = JSON.parse(m[2]);
  if (m[1] === 'ALMR22INFO') out.provenance.versions = o;
  else if (m[1] === 'ALMR22TAB') out.tables.push(o);
  else if (m[1] === 'ALMR22STAT') out.stats.push(o);
  else if (m[1] === 'ALMR22CONV') out.conv.push(o);
  else if (m[1] === 'ALMR22RAW') out.raw.push(arr(o, ['a', 'b', 'c', 'd', 'rows', 'truth']));
  else if (m[1] === 'ALMR22ENUM') out.enumerated.push(arr(o, ['a', 'c']));
  else if (m[1] === 'ALMR22DONE') done = true;
}
if (!done || !out.provenance.versions) { console.error('incomplete R output'); process.exit(1); }
writeFileSync(join(dirname(fileURLToPath(import.meta.url)), 'recover-2x2-reference.json'), JSON.stringify(out) + '\n');
console.log(`tables ${out.tables.length}, conv ${out.conv.length}, raw ${out.raw.length}, enumerated ${out.enumerated.length}`);
