// Builds netheat-reference.json from the output of netheat-reference.R (one or more files).
//   node netheat-reference-build.mjs out1.txt [out2.txt ...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const files = process.argv.slice(2);
if (!files.length) { console.error('give the R output file(s)'); process.exit(2); }
const nets = {}; let versions = null;
for (const f of files) {
  const txt = fs.readFileSync(f, 'utf8');
  if (!/^ALMEND$/m.test(txt)) { console.error(f + ': no ALMEND line, the R run did not finish'); process.exit(1); }
  for (const line of txt.split(/\r?\n/)) {
    let m = /^ALMVER (\S+) (\S+)/.exec(line); if (m) { versions = { R: m[1], netmeta: m[2] }; continue; }
    m = /^(ALMKRAHN|ALMTAUW|ALMDECOMP) (\S+) (\{.*\})\s*$/.exec(line);
    if (m) { (nets[m[2]] = nets[m[2]] || { id: m[2] })[{ ALMKRAHN: 'krahn', ALMTAUW: 'tauw', ALMDECOMP: 'decomp' }[m[1]]] = JSON.parse(m[3]); continue; }
    m = /^ALMHEAT (\S+) (common|random) (\{.*\})\s*$/.exec(line);
    if (m) { const n = nets[m[1]] = nets[m[1]] || { id: m[1] }; (n.heat = n.heat || {})[m[2]] = JSON.parse(m[3]); }
  }
}
const ids = Object.keys(nets).sort();
const body = '{\n"generator": "nma/validate/netheat-reference.R",\n"input": "nma/validate/displays-input.csv",\n"versions": ' + JSON.stringify(versions) + ',\n"networks": [\n' + ids.map((id) => JSON.stringify(nets[id])).join(',\n') + '\n]\n}\n';
fs.writeFileSync(path.join(here, 'netheat-reference.json'), body);
console.log('networks', ids.length, 'heat errors', ids.flatMap((id) => Object.values(nets[id].heat || {})).filter((h) => h.error).length, 'none', ids.flatMap((id) => Object.values(nets[id].heat || {})).filter((h) => 'none' in h).length, 'bytes', body.length);
