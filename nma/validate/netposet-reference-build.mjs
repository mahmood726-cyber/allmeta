// Builds netposet-reference.json from the output of netposet-reference.R.
//   node netposet-reference-build.mjs out.txt
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const f = process.argv[2];
if (!f) { console.error('give the R output file'); process.exit(2); }
const txt = fs.readFileSync(f, 'utf8');
if (!/^ALMNPDONE$/m.test(txt)) { console.error('no ALMNPDONE line, the R run did not finish'); process.exit(1); }
let versions = null, same = null; const cases = [];
for (const line of txt.split(/\r?\n/)) {
  const m = /^(ALMNP[A-Z]+) (.*)$/.exec(line); if (!m) continue;
  const o = JSON.parse(m[2]);
  if (m[1] === 'ALMNPINFO') versions = o; else if (m[1] === 'ALMNPSAME') same = o.same; else if (m[1] === 'ALMNPCASE') cases.push(o);
}
if (!versions || same === null || !cases.length) { console.error('incomplete R output'); process.exit(1); }
const body = '{\n"generator": "nma/validate/netposet-reference.R",\n"versions": ' + JSON.stringify(versions) + ',\n'
  + '"note": "Per ranking matrix P (rows = treatments, null = NA): netposet(P) M, M0, inferior and superior (rows of O), printed = print(po) joined with |, plot = ok or the error of plot(po); pc.* = prcomp(P, scale = TRUE). error / pc.error = the message R stopped with. matrixRouteEqualsNetmetaRoute: netposet(P-score matrix) gives the M0 of netposet(netmeta objects) for Linde2015.",\n'
  + '"matrixRouteEqualsNetmetaRoute": ' + same + ',\n"cases": [\n' + cases.map((c) => JSON.stringify(c)).join(',\n') + '\n]\n}\n';
fs.writeFileSync(path.join(here, 'netposet-reference.json'), body);
console.log('cases', cases.length, 'errors', cases.filter((c) => c.error).length, 'pc errors', cases.filter((c) => c.pc_error || c['pc.error']).length, 'bytes', body.length);
