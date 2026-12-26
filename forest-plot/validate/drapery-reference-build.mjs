// Builds drapery-reference.json from the output of drapery-reference.R (see the header of that script).
//   node drapery-reference-build.mjs out.txt
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const text = process.argv.slice(2).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
if (!/^ALMEND /m.test(text)) throw Error('The R output is incomplete (no ALMEND line).');
const ver = text.match(/ALMVER (\S+) (\S+) (\S+)/);
const data = {}, cases = [], errors = [];
for (const line of text.split('\n')) {
  let m = line.match(/^ALMDATA (\S+) (.*?)\s*$/);
  if (m) { data[m[1]] = JSON.parse(m[2]); continue; }
  m = line.match(/^ALMCASE (\S+) (\S+) (.*?)\s*$/);
  if (!m) continue;
  if (m[3].startsWith('ERR')) errors.push({ id: m[1], setting: Number(m[2]), error: m[3].slice(4).trim() });
  else cases.push({ id: m[1], setting: Number(m[2]), ...JSON.parse(m[3]) });
}
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const ids = Object.keys(data);
const head = { provenance: { script: 'forest-plot/validate/drapery-reference.R', R: ver[1], meta: ver[2], metadat: ver[3],
  script_md5: md5(fs.readFileSync(path.join(here, 'drapery-reference.R'), 'utf8').replace(/\r\n/g, '\n')), serialization: 'sprintf("%.17g")',
  datasets: ids.length, cases: cases.length }, errors };
const body = JSON.stringify(head, null, 1).replace(/\n}$/, ',\n "data": {\n' + ids.map((k) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(data[k])).join(',\n') +
  '\n },\n "cases": [\n' + cases.map((c) => '  ' + JSON.stringify(c)).join(',\n') + '\n ]\n}');
fs.writeFileSync(path.join(here, 'drapery-reference.json'), body + '\n');
console.log('datasets', ids.length, 'cases', cases.length, 'errors', errors.length);
