// Builds single-arm-reference.json from the output of single-arm-reference.R (one or more files, any order).
//   node single-arm-reference-build.mjs out1.txt [out2.txt ...]
// Per-study vectors that do not depend on the tau^2 estimator (TE, seTE, study intervals, incr, weights) are kept once, on the REML line of
// each (data set, measure).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const files = process.argv.slice(2);
if (!files.length) { console.error('give the R output file(s)'); process.exit(2); }
let versions = null; const sets = [], alt = [], fits = [];  // alt: study intervals of the other method.ci
for (const f of files) {
  const txt = fs.readFileSync(f, 'utf8');
  if (!/^ALMEND$/m.test(txt)) { console.error(f + ': no ALMEND line, the R run did not finish'); process.exit(1); }
  for (const line of txt.split(/\r?\n/)) {
    const m = /^(ALM[A-Z]+) (\{.*\})$/.exec(line); if (!m) continue;
    const o = JSON.parse(m[2]);
    if (m[1] === 'ALMVER') versions = o;
    else if (m[1] === 'ALMSET') sets.push(o);
    else if (m[1] === 'ALMALT') alt.push(o);
    else if (m[1] === 'ALMFIT') { if (o.tau !== 'REML') { delete o.TE; delete o.seTE; delete o.incr; delete o.wc; delete o.wr; delete o.lower; delete o.upper; } fits.push(o); }
  }
}
sets.sort((a, b) => a.index - b.index);
if (!versions || sets.length !== versions.sets) { console.error('expected ' + (versions && versions.sets) + ' data sets, found ' + sets.length); process.exit(1); }
const key = (o) => [String(sets.findIndex((s) => s.id === o.id)).padStart(3, '0'), o.sm, o.tau || ''].join('|');
alt.sort((a, b) => key(a) < key(b) ? -1 : 1); fits.sort((a, b) => key(a) < key(b) ? -1 : 1);
const out = { generator: 'proportion-ma/validate/single-arm-reference.R', versions, sets, alt, fits };
const body = '{\n"generator": ' + JSON.stringify(out.generator) + ',\n"versions": ' + JSON.stringify(versions) + ',\n"sets": [\n' + sets.map((s) => JSON.stringify(s)).join(',\n') +
  '\n],\n"alt": [\n' + alt.map((s) => JSON.stringify(s)).join(',\n') + '\n],\n"fits": [\n' + fits.map((s) => JSON.stringify(s)).join(',\n') + '\n]\n}\n';
fs.writeFileSync(path.join(here, 'single-arm-reference.json'), body);
console.log('sets', sets.length, 'alt', alt.length, 'fits', fits.length, 'errors', fits.filter((x) => x.error).length, 'bytes', body.length);
