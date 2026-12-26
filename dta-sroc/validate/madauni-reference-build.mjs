// Builds madauni-reference.json from the output of madauni-reference.R:  node madauni-reference-build.mjs out.txt
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const text = fs.readFileSync(process.argv[2], 'utf8');
if (!/^ALMEND/m.test(text)) throw Error('The R output is incomplete (no ALMEND line).');
const ver = text.match(/ALMVER (\S+) (\S+) (\S+)/), data = {}, cases = new Map();
for (const line of text.split('\n')) {
  let m = line.match(/^ALMDATA (\S+) (.*?)\s*$/);
  if (m) { data[m[1]] = JSON.parse(m[2]); continue; }
  m = line.match(/^ALM(MADA|MF) (\S+) (\S+) (\S+) (\S+) (.*?)\s*$/);
  if (!m) continue;
  const key = m.slice(2, 6).join(' ');
  if (!cases.has(key)) cases.set(key, { id: m[2], control: m[3], level: Number(m[4]), type: m[5] });
  cases.get(key)[m[1] === 'MADA' ? 'mada' : 'metafor'] = JSON.parse(m[6]);
}
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const out = { provenance: { script: 'dta-sroc/validate/madauni-reference.R', R: ver[1], mada: ver[2], metafor: ver[3],
  script_md5: md5(fs.readFileSync(path.join(here, 'madauni-reference.R'), 'utf8').replace(/\r\n/g, '\n')), serialization: 'sprintf("%.17g")', cases: cases.size } };
const body = JSON.stringify(out, null, 1).replace(/\n}$/, ',\n "data": {\n' + Object.keys(data).map((k) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(data[k])).join(',\n') +
  '\n },\n "cases": [\n' + [...cases.values()].map((c) => '  ' + JSON.stringify(c)).join(',\n') + '\n ]\n}');
fs.writeFileSync(path.join(here, 'madauni-reference.json'), body + '\n');
console.log('datasets', Object.keys(data).length, 'cases', cases.size);
