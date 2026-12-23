// Builds netmetabin-reference.json from the output of netmetabin-reference.R (one or more files).
//   node netmetabin-reference-build.mjs out1.txt [out2.txt ...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const files = process.argv.slice(2);
if (!files.length) { console.error('give the R output file(s)'); process.exit(2); }
const sets = {}; let versions = null;
for (const f of files) {
  const txt = fs.readFileSync(f, 'utf8');
  if (!/^ALMEND$/m.test(txt)) { console.error(f + ': no ALMEND line, the R run did not finish'); process.exit(1); }
  // a warning text with a line break (older runs of the R script) continues on the next line: join it with one space
  const lines = [];
  for (const raw of txt.split(/\r?\n/)) { if (/^ALM/.test(raw) || !lines.length) lines.push(raw); else if (raw.trim()) lines[lines.length - 1] += ' ' + raw.trim(); }
  for (const line of lines) {
    let m = /^ALMVER (\S+) (\S+) (\S+)/.exec(line); if (m) { versions = { R: m[1], netmeta: m[2], meta: m[3] }; continue; }
    m = /^ALMDATA (\S+) (\{.*\})\s*$/.exec(line);
    if (m) { (sets[m[1]] = sets[m[1]] || { id: m[1], fits: {} }).data = JSON.parse(m[2]); continue; }
    m = /^ALMFIT (\S+) (MH|NCH) (cc|nocc) (\{.*\})\s*$/.exec(line);
    if (m) (sets[m[1]] = sets[m[1]] || { id: m[1], fits: {} }).fits[m[2] + '_' + m[3]] = JSON.parse(m[4]);
  }
}
const ids = Object.keys(sets).sort();
for (const id of ids) if (!sets[id].data || Object.keys(sets[id].fits).length !== 4) { console.error(id + ': incomplete'); process.exit(1); }
const body = '{\n"generator": "nma/validate/netmetabin-reference.R",\n"versions": ' + JSON.stringify(versions) + ',\n"sets": [\n' + ids.map((id) => JSON.stringify(sets[id])).join(',\n') + '\n]\n}\n';
fs.writeFileSync(path.join(here, 'netmetabin-reference.json'), body);
const all = ids.flatMap((id) => Object.values(sets[id].fits));
console.log('sets', ids.length, 'fits', all.length, 'R errors', all.filter((x) => x.error).length, 'bytes', body.length);
