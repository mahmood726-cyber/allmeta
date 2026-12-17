// Builds diag-reference.json from the output of diag-reference.R (one or several files, e.g. one per ALMDIAG_PART).
// node diag-reference-build.mjs out1.txt [out2.txt ...]
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node diag-reference-build.mjs <R output> [...]'); process.exit(2); }
const fix = (v) => v === 'Inf' ? Infinity : v === '-Inf' ? -Infinity : Array.isArray(v) ? v.map(fix) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fix(x)])) : v;
let info = null; const sets = {}, fits = []; let done = 0;
for (const f of files) for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
  if (line.startsWith('ALMDIAGDONE')) { done++; continue; }
  const m = /^(ALMDIAG[A-Z]+) (.*)$/.exec(line); if (!m) continue;
  const o = JSON.parse(m[2]);
  if (m[1] === 'ALMDIAGINFO') info = o;
  else if (m[1] === 'ALMDIAGDATA') { const { set, ...d } = o; sets[set] = d; }
  else if (m[1] === 'ALMDIAGFIT') fits.push(o);
}
if (done !== files.length) { console.error(`only ${done} of ${files.length} files ended with ALMDIAGDONE`); process.exit(1); }
if (!info) { console.error('no ALMDIAGINFO line'); process.exit(1); }
const order = Object.keys(sets).sort();
fits.sort((a, b) => order.indexOf(a.set) - order.indexOf(b.set) || a.rho - b.rho || a.model.localeCompare(b.model) * -1 || a.method.localeCompare(b.method) * -1);
const out = { source: 'multilevel-ma/validate/diag-reference.R', info, sets: Object.fromEntries(order.map((n) => [n, sets[n]])), fits };
// JSON has no Infinity: keep them as strings, the test turns them back.
const text = JSON.stringify(out, (k, v) => v === Infinity ? 'Inf' : v === -Infinity ? '-Inf' : v);
writeFileSync(join(here, 'diag-reference.json'), text + '\n');
console.log(`${order.length} data sets, ${fits.length} fits, ${(text.length / 1024).toFixed(0)} kB`);
