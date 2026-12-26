// Builds person-time-reference.json from the output of person-time-reference.R (one or more files, any order).
//   node person-time-reference-build.mjs out1.txt [out2.txt ...]
// Per-study vectors that do not depend on the tau^2 estimator (TE, seTE, incr, common weights), and the random-effects weights, are kept once,
// on the REML line of each (data set, drop, measure, method).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const files = process.argv.slice(2);
if (!files.length) { console.error('give the R output file(s)'); process.exit(2); }
let versions = null; const sets = [], mhf = [], fits = [];
for (const f of files) {
  const txt = fs.readFileSync(f, 'utf8');
  if (!/^ALMEND$/m.test(txt)) { console.error(f + ': no ALMEND line, the R run did not finish'); process.exit(1); }
  for (const line of txt.split(/\r?\n/)) {
    const m = /^(ALM[A-Z]+) (\{.*\})$/.exec(line); if (!m) continue;
    const o = JSON.parse(m[2]);
    if (m[1] === 'ALMVER') versions = o;
    else if (m[1] === 'ALMSET') sets.push(o);
    else if (m[1] === 'ALMMHF') mhf.push(o);
    else if (m[1] === 'ALMFIT') { if (o.tau !== 'REML') { delete o.TE; delete o.seTE; delete o.incr; delete o.wc; delete o.wr; } fits.push(o); }
  }
}
sets.sort((a, b) => a.index - b.index);
if (!versions || sets.length !== versions.sets) { console.error('expected ' + (versions && versions.sets) + ' data sets, found ' + sets.length); process.exit(1); }
const key = (o) => [String(sets.findIndex((s) => s.id === o.id)).padStart(3, '0'), o.drop, o.sm, o.method || '', o.tau || '', o.correct || ''].join('|');
mhf.sort((a, b) => key(a) < key(b) ? -1 : 1); fits.sort((a, b) => key(a) < key(b) ? -1 : 1);
const out = { generator: 'mh-peto/validate/person-time-reference.R', versions, sets, mhf, fits };
const body = '{\n"generator": ' + JSON.stringify(out.generator) + ',\n"versions": ' + JSON.stringify(versions) + ',\n"sets": [\n' + sets.map((s) => JSON.stringify(s)).join(',\n') +
  '\n],\n"mhf": [\n' + mhf.map((s) => JSON.stringify(s)).join(',\n') + '\n],\n"fits": [\n' + fits.map((s) => JSON.stringify(s)).join(',\n') + '\n]\n}\n';
fs.writeFileSync(path.join(here, 'person-time-reference.json'), body);
console.log('sets', sets.length, 'mhf', mhf.length, 'fits', fits.length, 'errors', fits.filter((x) => x.error).length, 'bytes', body.length);
