// Builds displays-reference.json from the output of displays-reference.R (see the header of that script).
//   node displays-reference-build.mjs out1.txt [out2.txt ...]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const texts = process.argv.slice(2).map((f) => fs.readFileSync(f, 'utf8'));
texts.forEach((t, i) => { if (!/^ALMEND /m.test(t)) throw Error('The R output ' + process.argv[2 + i] + ' is incomplete (no ALMEND line).'); });
const text = texts.join('\n');
const ver = text.match(/ALMVER (\S+) (\S+) (\S+)/);
const nets = {}, errors = [];
for (const line of text.split('\n')) {
  const m = line.match(/^ALM(NET|HAT|CONTRIB|RANK|MVN|FUNNEL) (\S+) (.*?)\s*$/);
  if (!m) continue;
  const at = m[3].indexOf('{'), key = (m[1] + ' ' + (at < 0 ? m[3] : m[3].slice(0, at))).trim().toLowerCase().replace(/ /g, '_');
  if (at < 0) { errors.push({ id: m[2], item: key }); continue; }
  (nets[m[2]] = nets[m[2]] || {})[key] = JSON.parse(m[3].slice(at));
}
const md5 = (f) => crypto.createHash('md5').update(fs.readFileSync(path.join(here, f), 'utf8').replace(/\r\n/g, '\n')).digest('hex');
const ids = Object.keys(nets).sort();
const head = { provenance: { script: 'nma/validate/displays-reference.R', R: ver[1], netmeta: ver[2], meta: ver[3], script_md5: md5('displays-reference.R'),
  input: 'nma/validate/displays-input.csv', input_md5: md5('displays-input.csv'), serialization: 'sprintf("%.17g")', networks: ids.length }, errors };
// Simulated rank probabilities are kept to 6 decimals (their simulation error is about 1e-3).
const round = (o) => { for (const k of Object.keys(o)) if (/^(rank|mvn)_/.test(k)) for (const f of ['sim', 'sucra_sim', 'meanrank_sim']) if (o[k][f]) o[k][f] = JSON.parse(JSON.stringify(o[k][f], (kk, v) => (typeof v === 'number' ? Number(v.toFixed(6)) : v))); return o; };
const body = JSON.stringify(head, null, 1).replace(/\n}$/, ',\n "networks": {\n' + ids.map((k) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(round(nets[k]))).join(',\n') + '\n }\n}');
fs.writeFileSync(path.join(here, 'displays-reference.json'), body + '\n');
console.log('networks', ids.length, 'errors', errors.length, 'bytes', body.length);
