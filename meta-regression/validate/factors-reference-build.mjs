// Builds factors-reference.json from the output of factors-reference.R (see the header of that script).
//   node factors-reference-build.mjs out1.txt [out2.txt ...]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const text = process.argv.slice(2).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
if (!/^ALMEND /m.test(text)) throw Error('The R output is incomplete (no ALMEND line).');
const ver = text.match(/ALMVER (\S+) (\S+) (\S+)/);
const data = {}, fits = [], perms = [], errors = [];
for (const line of text.split('\n')) {
  let m = line.match(/^ALMDATA (\S+) (.*?)\s*$/);
  if (m) { data[m[1]] = JSON.parse(m[2]); continue; }
  m = line.match(/^ALM(FIT|PERM) (\S+) (\S+) (\S+) (.*?)\s*$/);
  if (!m) continue;
  if (m[5].startsWith('ERR')) errors.push({ id: m[2], method: m[3], test: m[4], error: m[5].slice(4).trim() });
  else (m[1] === 'FIT' ? fits : perms).push({ id: m[2], method: m[3], test: m[4], ...JSON.parse(m[5]) });
}
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const sortBy = (a) => a.sort((x, y) => (x.id + x.method + x.test < y.id + y.method + y.test ? -1 : 1));
sortBy(fits); sortBy(perms);
const ids = Object.keys(data).sort();
const out = { provenance: { script: 'meta-regression/validate/factors-reference.R', R: ver[1], metafor: ver[2], metadat: ver[3],
  script_md5: md5(fs.readFileSync(path.join(here, 'factors-reference.R'), 'utf8').replace(/\r\n/g, '\n')), serialization: 'sprintf("%.17g")',
  fits: fits.length, permutation_tests: perms.length }, errors };
const body = JSON.stringify(out, null, 1).replace(/\n}$/, ',\n "data": {\n' + ids.map((k) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(data[k])).join(',\n') +
  '\n },\n "fits": [\n' + fits.map((c) => '  ' + JSON.stringify(c)).join(',\n') + '\n ],\n "perms": [\n' + perms.map((c) => '  ' + JSON.stringify(c)).join(',\n') + '\n ]\n}');
fs.writeFileSync(path.join(here, 'factors-reference.json'), body + '\n');
console.log('datasets', ids.length, 'fits', fits.length, 'perms', perms.length, 'errors', errors.length);
