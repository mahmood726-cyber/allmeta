// node summarise.cjs results-no_bias.json results-Stanley2017.json  -> RESULTS-tables.md (stdout)
'use strict';
const fs = require('fs'), f3 = (x) => isFinite(x) ? x.toFixed(3) : 'NA', L = [];
for (const file of process.argv.slice(2)) {
  const R = JSON.parse(fs.readFileSync(file, 'utf8')), methods = Object.keys(R[0].methods);
  L.push(`### ${file.replace(/^.*results-|\.json$/g, '')}: ${R.length} conditions, ${R[0].methods[methods[0]].allmeta.n} repetitions each`, '',
    '| method | datasets | allmeta answered | R answered | both answered | estimates differing by more than 0.0001 | by more than 0.01 | of those, allmeta nearer the truth | R nearer | only allmeta answered | only R answered |', '|---|---|---|---|---|---|---|---|---|---|---|');
  for (const m of methods) { const t = { n: 0, a: 0, r: 0, both: 0, d4: 0, d2: 0, ab: 0, rb: 0, oa: 0, or: 0 };
    for (const c of R) { const x = c.methods[m]; t.n += x.allmeta.n; t.a += x.allmeta.converged * x.allmeta.n; t.r += x.R.converged * x.R.n; t.both += x.same.n; t.d4 += x.same.over1e4; t.d2 += x.same.over1e2; t.ab += x.same.aBetter; t.rb += x.same.rBetter; t.oa += x.same.onlyAllmeta; t.or += x.same.onlyR; }
    L.push(`| ${m} | ${t.n} | ${(100 * t.a / t.n).toFixed(2)}% | ${(100 * t.r / t.n).toFixed(2)}% | ${t.both} | ${t.d4} | ${t.d2} | ${t.ab} | ${t.rb} | ${Math.round(t.oa)} | ${Math.round(t.or)} |`); }
  L.push('', '| method | program | median absolute bias | median RMSE | conditions with coverage 0.93 to 0.97 | lowest coverage | median coverage | median interval width | conditions answered in under 95% of datasets |', '|---|---|---|---|---|---|---|---|---|');
  const md = (a) => { a = a.filter(isFinite).sort((x, y) => x - y); return a[Math.floor(a.length / 2)]; };
  for (const m of methods) for (const p of ['allmeta', 'R']) { const S = R.map((c) => c.methods[m][p]);
    L.push(`| ${m} | ${p} | ${f3(md(S.map((s) => Math.abs(s.bias))))} | ${f3(md(S.map((s) => s.rmse)))} | ${S.filter((s) => s.coverage >= 0.93 && s.coverage <= 0.97).length} of ${S.length} | ${f3(Math.min(...S.map((s) => s.coverage).filter(isFinite)))} | ${f3(md(S.map((s) => s.coverage)))} | ${f3(md(S.map((s) => s.width)))} | ${S.filter((s) => s.converged < 0.95).length} |`); }
  L.push('');
}
console.log(L.join('\n'));
