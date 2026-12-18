// Builds gemtc-reference.json from the output of gemtc-reference.R and normal-exact-reference.R.
//   node gemtc-reference-build.mjs gemtc-out.txt exact-out.txt
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const [gf, xf] = process.argv.slice(2);
if (!gf || !xf) { console.error('give the two R output files: gemtc-reference.R output, then normal-exact-reference.R output'); process.exit(2); }
const g = fs.readFileSync(gf, 'utf8'), x = fs.readFileSync(xf, 'utf8');
for (const [f, t] of [[gf, g], [xf, x]]) if (!/^ALMEND\s*$/m.test(t)) { console.error(f + ': no ALMEND line, the R run did not finish'); process.exit(1); }
const data = {}, summaries = {}, lp = [], exact = {}; let versions = null;
for (const line of g.split(/\r?\n/)) {
  let m = /^ALMVER (\S+) (\S+)/.exec(line); if (m) { versions = { R: m[1], gemtc: m[2] }; continue; }
  m = /^ALM(AB|RE) (\S+) (\{.*\})\s*$/.exec(line); if (m) { (data[m[2]] = data[m[2]] || {})[m[1].toLowerCase()] = JSON.parse(m[3]); continue; }
  m = /^ALMSUM (\S+) (\{.*\})\s*$/.exec(line); if (m) { summaries[m[1]] = JSON.parse(m[2]); continue; }
  m = /^ALMLP (\S+) (\S+) (\S+) (\{.*\})\s*$/.exec(line); if (m) lp.push(Object.assign({ data: m[1], likelihood: m[2], linearModel: m[3] }, JSON.parse(m[4])));
}
for (const line of x.split(/\r?\n/)) { const m = /^ALMEXACT (\S+) (\{.*\})\s*$/.exec(line); if (m) exact[m[1]] = JSON.parse(m[2]); }
const nd = Object.keys(data).length, ns = Object.keys(summaries).length, nx = Object.keys(exact).length;
if (nd !== 7 || ns !== 8 || lp.length !== 72 || nx !== 3) { console.error('incomplete: data ' + nd + ', summaries ' + ns + ', log-density points ' + lp.length + ', exact ' + nx); process.exit(1); }
const rows = (o) => '{\n' + Object.keys(o).sort().map((k) => JSON.stringify(k) + ': ' + JSON.stringify(o[k])).join(',\n') + '\n}';
const body = '{\n"generator": "bayesian-nma/validate/gemtc-reference.R and normal-exact-reference.R",\n'
  + '"source": "Data sets and reference posterior summaries are those shipped with the R package gemtc (van Valkenhoef and Kuiper, CRAN, GPL-3): data/*.rdata and tests/data/*.summaries.txt.",\n'
  + '"versions": ' + JSON.stringify(versions) + ',\n"data": ' + rows(data) + ',\n"summaries": ' + rows(summaries) + ',\n"exact": ' + rows(exact) + ',\n"logPosterior": [\n' + lp.map((r) => JSON.stringify(r)).join(',\n') + '\n]\n}\n';
JSON.parse(body);
fs.writeFileSync(path.join(here, 'gemtc-reference.json'), body);
console.log('data sets', nd, 'summaries', ns, 'log-density points', lp.length, 'exact', nx, 'bytes', body.length);
