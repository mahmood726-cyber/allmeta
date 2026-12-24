// Builds replication-design-reference.json from the output of replication-design-reference.R.
//   node replication-design-reference-build.mjs out.txt [more parts ...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const files = process.argv.slice(2);
if (!files.length) { console.error('give the R output file(s)'); process.exit(2); }
const txt = files.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
const done = new Set([...txt.matchAll(/^ALMRDDONE ?(\w*)/gm)].map((m) => m[1]));
if (!(done.has('') || ['sig', 'rs', 'ctl', 'pow', 'lev', 'lim'].every((p) => done.has(p)))) { console.error('the R run did not finish: parts done = ' + [...done].join(' ')); process.exit(1); }
let versions = null; const t = { ALMRDSIG: [], ALMRDRS: [], ALMRDCTL: [], ALMRDPOW: [], ALMRDLEV: [], ALMRDLIM: [] };
for (const line of txt.split(/\r?\n/)) {
  const m = /^(ALMRD[A-Z]+) (.*)$/.exec(line); if (!m) continue;
  if (m[1] === 'ALMRDINFO') versions = JSON.parse(m[2]); else if (t[m[1]]) t[m[1]].push(JSON.parse(m[2]));
}
if (!versions || Object.values(t).some((a) => !a.length)) { console.error('incomplete R output'); process.exit(1); }
const rows = (a) => '[\n' + a.map((r) => JSON.stringify(r)).join(',\n') + '\n]';
const size = '"zo","power","level","alternative","designPrior","shrinkage","h","r.c","r.power","own.c","own.power","own.max","own.max.at","r.warning","r.error"';
const body = '{\n"generator": "reverse-bayes/validate/replication-design-reference.R",\n"versions": ' + JSON.stringify(versions) + ',\n'
  + '"note": "Rows are arrays, columns named in *.columns. r.c = what ReplicationSuccess returns for the relative sample size (null = NaN / NA); r.power = the package\'s own power function at r.c; own.c = smallest c in [1e-6, 1e6] at which the power written out from the model reaches the target (scan and uniroot at 1e-15; null = not reached in that range, then own.max is the largest power on the scan and own.max.at where); own.power = that power at own.c. controlled rows end with own.power.at.r.c = the power (exact threshold, heterogeneity h used) at the size R returns. limit rows end with the power for c to infinity. power rows: type significance or the threshold type; r.power and r.power.strict from powerSignificance / powerReplicationSuccess (strict = TRUE adds the other tail for two-sided); r.level / own.level = threshold for the sceptical p-value from levelSceptical and exact; r.effect = effectSizeSignificance / effectSizeReplicationSuccess. level rows: controlled threshold from levelSceptical (r.level) and exact (own.level), the type I error rate T1EpSceptical reports at r.level (r.t1e), the same by integration at tolerance 1e-13 (own.t1e.at.r.level), at the exact threshold (own.t1e), and the target level^2.",\n'
  + '"significance.columns": [' + size + '],\n"significance": ' + rows(t.ALMRDSIG) + ',\n'
  + '"success.columns": ["type",' + size + '],\n"success": ' + rows(t.ALMRDRS) + ',\n'
  + '"controlled.columns": ["type",' + size + ',"own.power.at.r.c"],\n"controlled": ' + rows(t.ALMRDCTL) + ',\n'
  + '"limit.columns": ["type",' + size + ',"power.limit"],\n"limit": ' + rows(t.ALMRDLIM) + ',\n'
  + '"power.columns": ["type","zo","c","level","alternative","designPrior","shrinkage","h","r.power","r.power.strict","own.power","r.level","own.level","r.effect","r.message"],\n"power": ' + rows(t.ALMRDPOW) + ',\n'
  + '"level.columns": ["level","alternative","c","r.level","own.level","r.t1e","own.t1e.at.r.level","own.t1e","target","r.error"],\n"level": ' + rows(t.ALMRDLEV) + '\n}\n';
JSON.parse(body);
fs.writeFileSync(path.join(here, 'replication-design-reference.json'), body);
console.log(Object.entries(t).map(([k, a]) => k + ' ' + a.length).join(', '), 'bytes', body.length);
