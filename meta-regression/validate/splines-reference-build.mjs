// Builds splines-reference.json from the output of splines-reference.R (see the header of that script).
//   node splines-reference-build.mjs out1.txt [out2.txt ...]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const files = process.argv.slice(2);
if (!files.length) throw Error('give the R output file(s)');
const text = files.map((f) => { const t = fs.readFileSync(f, 'utf8'); if (!/^ALMEND /m.test(t)) throw Error(f + ': the R output is incomplete (no ALMEND line).'); return t; }).join('\n');
const ver = text.match(/ALMVER (\S+) (\S+) (\S+) (\S+)/);
const data = {}, fits = [], knots = [], refused = [], errors = [];
for (const line of text.split('\n')) {
  let m = line.match(/^ALMDATA (\S+) (.*?)\s*$/);
  if (m) { data[m[1]] = JSON.parse(m[2]); continue; }
  m = line.match(/^ALMKNOT (\S+) (\d+) (.*?)\s*$/);
  if (m) { knots.push({ id: m[1], nk: Number(m[2]), ...JSON.parse(m[3]) }); continue; }
  m = line.match(/^ALMNOSPLINE (\S+) (.*?)\s*$/);
  if (m) { refused.push({ id: m[1], ...JSON.parse(m[2]) }); continue; }
  m = line.match(/^ALMFIT (\S+) (\S+) (\S+) (.*?)\s*$/);
  if (!m) continue;
  if (m[4].startsWith('ERR')) errors.push({ id: m[1], method: m[2], test: m[3], error: m[4].slice(4).trim() });
  else fits.push({ id: m[1], method: m[2], test: m[3], ...JSON.parse(m[4]) });
}
const key = (x) => x.id + ' ' + (x.method || String(x.nk).padStart(2, '0')) + ' ' + (x.test || '');
fits.sort((a, b) => (key(a) < key(b) ? -1 : 1)); knots.sort((a, b) => (key(a) < key(b) ? -1 : 1));
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const ids = Object.keys(data).sort();
const out = { provenance: { script: 'meta-regression/validate/splines-reference.R', R: ver[1], metafor: ver[2], metadat: ver[3], Hmisc_source: ver[4],
  script_md5: md5(fs.readFileSync(path.join(here, 'splines-reference.R'), 'utf8').replace(/\r\n/g, '\n')), serialization: 'sprintf("%.17g")',
  knot_cases: knots.length, fits: fits.length }, errors, refused };
const body = JSON.stringify(out, null, 1).replace(/\n}$/, ',\n "data": {\n' + ids.map((k) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(data[k])).join(',\n') +
  '\n },\n "knots": [\n' + knots.map((c) => '  ' + JSON.stringify(c)).join(',\n') + '\n ],\n "fits": [\n' + fits.map((c) => '  ' + JSON.stringify(c)).join(',\n') + '\n ]\n}');
JSON.parse(body);
fs.writeFileSync(path.join(here, 'splines-reference.json'), body + '\n');
console.log('knot cases', knots.length, '(errors in R', knots.filter((k) => k.error).length + ', warnings', knots.filter((k) => k.warning).length + ')', 'data sets', ids.length, 'fits', fits.length, 'fit errors', errors.length, 'refused by R', refused.length, 'bytes', body.length);
