// node summarise.cjs --js /home/user/kt-out --r /home/user/kt-out-r --dir .   -> results.json, RESULTS-tables.md
'use strict';
const fs = require('fs'), path = require('path');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const jsDir = arg('js'), rDir = arg('r'), dir = arg('dir', __dirname), tag = arg('tag', '');
const val = (x) => x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : x == null ? NaN : x;
const cells = {}; // id -> { cell, m: { method: { rep -> [est, lo, hi] } } }
for (const f of fs.readdirSync(jsDir)) { if (!/^cell-/.test(f)) continue; const r = JSON.parse(fs.readFileSync(path.join(jsDir, f), 'utf8')), C = cells[r.cell.id] = cells[r.cell.id] || { cell: r.cell, m: {}, primary: {} };
  for (const [n, M] of Object.entries(r.methods)) { const t = C.m[n] = C.m[n] || {}; M.est.forEach((e, i) => { t[r.from + i] = [val(e), val(M.lo[i]), val(M.hi[i])]; }); }
  (r.primary || []).forEach((p, i) => { C.primary[r.from + i] = p; }); }
const rcells = {};
if (rDir && fs.existsSync(rDir)) for (const f of fs.readdirSync(rDir)) { if (!/^rcell-/.test(f)) continue; const r = JSON.parse(fs.readFileSync(path.join(rDir, f), 'utf8')), C = rcells[r.cell.id] = rcells[r.cell.id] || { m: {} };
  for (const [n, M] of Object.entries(r.methods)) { const t = C.m[n] = C.m[n] || {}; M.est.forEach((e, i) => { t[r.from + i] = [val(e), val(M.lo[i]), val(M.hi[i])]; }); } }
function score(reps, truth) {
  let n = 0, ok = 0, sb = 0, sq = 0, cov = 0; const w = [];
  for (const r of Object.values(reps)) { n++; if (!(isFinite(r[0]) && isFinite(r[1]) && isFinite(r[2]))) continue; ok++; sb += r[0] - truth; sq += (r[0] - truth) ** 2; if (r[1] <= truth && truth <= r[2]) cov++; w.push(r[2] - r[1]); }
  w.sort((a, b) => a - b); const c = cov / ok;
  return { n, fail: 1 - ok / n, bias: sb / ok, rmse: Math.sqrt(sq / ok), coverage: c, mcse: Math.sqrt(c * (1 - c) / ok), width: w.length ? w[Math.floor(w.length / 2)] : NaN, coverageOfAll: cov / n };
}
const inBand = (s) => s.coverage >= 0.93 && s.coverage <= 0.97 && s.fail <= 0.01;
const PAIRS = { rma_default: 'iv_reml_wald', rma_knha: 'iv_reml_hk', rma_mh: 'mh', rma_peto: 'peto', metabin_common: 'emu_metabin_common', metabin_random: 'emu_metabin_random', metabin_random_hk: 'emu_metabin_random_hk', glmm_umfs: 'glmm_umfs', glmm_cmal: 'glmm_cmal' };
const out = { cells: [], agreement: {} };
for (const id of Object.keys(cells).map(Number).sort((a, b) => a - b)) {
  const C = cells[id], row = { cell: C.cell, js: {}, r: {}, primary: {} };
  for (const [n, reps] of Object.entries(C.m)) row.js[n] = score(reps, C.cell.theta);
  for (const p of Object.values(C.primary)) row.primary[p] = (row.primary[p] || 0) + 1;
  if (rcells[id]) for (const [n, reps] of Object.entries(rcells[id].m)) {
    row.r[n] = score(reps, C.cell.theta); const e = PAIRS[n], J = e && C.m[e], A = out.agreement[n] = out.agreement[n] || { jsEngine: e, both: 0, max: 0, over1e5: 0, over1e3: 0, onlyJS: 0, onlyR: 0, neither: 0, cellsWithOver1e3: [] }; if (!J) continue; let big = 0;
    for (const [rep, y] of Object.entries(reps)) { const x = J[rep]; if (!x) continue; const xo = isFinite(x[0]) && isFinite(x[1]) && isFinite(x[2]), yo = isFinite(y[0]) && isFinite(y[1]) && isFinite(y[2]);
      if (xo && yo) { const d = Math.max(Math.abs(x[0] - y[0]), Math.abs(x[1] - y[1]), Math.abs(x[2] - y[2])); A.both++; A.max = Math.max(A.max, d); if (d > 1e-5) A.over1e5++; if (d > 1e-3) { A.over1e3++; big++; } } else if (xo) A.onlyJS++; else if (yo) A.onlyR++; else A.neither++; }
    if (big) A.cellsWithOver1e3.push(id + ':' + big);
  }
  out.cells.push(row);
}
// ---- tables ----
const methods = [...new Set(out.cells.flatMap((c) => Object.keys(c.js)))], f3 = (x) => isFinite(x) ? x.toFixed(3) : 'NA', L = [];
const N = out.cells.length, reps = out.cells.map((c) => c.js.suggested ? c.js.suggested.n : 0);
L.push(`Cells: ${N}. Repetitions per cell for the engines: ${Math.min(...reps)} to ${Math.max(...reps)}. Real R: ${Object.keys(rcells).length} cells.`, '');
const summary = (pred, title) => { L.push(`### ${title}`, '', '| method | cells in band | lowest coverage | median coverage | highest coverage | cells with failures above 1% | mean failure rate | median RMSE | median interval width |', '|---|---|---|---|---|---|---|---|---|');
  for (const m of methods) { const S = out.cells.filter((c) => pred(c.cell) && c.js[m]).map((c) => c.js[m]); if (!S.length) continue; const cov = S.map((s) => s.coverage).filter(isFinite).sort((a, b) => a - b), md = (a) => { a = a.filter(isFinite).sort((x, y) => x - y); return a[Math.floor(a.length / 2)]; };
    L.push(`| ${m} | ${S.filter(inBand).length} of ${S.length} | ${f3(cov[0])} | ${f3(md(cov))} | ${f3(cov[cov.length - 1])} | ${S.filter((s) => s.fail > 0.01).length} | ${f3(S.reduce((a, s) => a + s.fail, 0) / S.length)} | ${f3(md(S.map((s) => s.rmse)))} | ${f3(md(S.map((s) => s.width)))} |`); } L.push(''); };
summary(() => true, 'All cells');
for (const p of [0.005, 0.02, 0.1]) summary((c) => c.p0 === p, `Control risk ${p}`);
for (const t of [0, 0.3, 0.7]) summary((c) => c.tau === t, `Between-study SD ${t}`);
for (const k of [3, 5, 10, 20]) summary((c) => c.k === k, `${k} studies`);
L.push('### Real R on the first repetitions, and agreement with the engine of the same method', '', '| R call | cells in band (noisy: 100 repetitions) | lowest coverage | mean failure rate | engine compared | datasets both answered | largest difference | differences above 1e-5 | above 1e-3 | only the engine answered | only R answered |', '|---|---|---|---|---|---|---|---|---|---|---|');
for (const [n, A] of Object.entries(out.agreement)) { const S = out.cells.filter((c) => c.r[n]).map((c) => c.r[n]), cov = S.map((s) => s.coverage).filter(isFinite).sort((a, b) => a - b);
  L.push(`| ${n} | ${S.filter(inBand).length} of ${S.length} | ${f3(cov[0])} | ${f3(S.reduce((a, s) => a + s.fail, 0) / S.length)} | ${A.jsEngine || ''} | ${A.both} | ${A.max.toExponential(1)} | ${A.over1e5} | ${A.over1e3} | ${A.onlyJS} | ${A.onlyR} |`); }
L.push('', '### Cells where no method is in band', '');
const none = out.cells.filter((c) => !Object.values(c.js).some(inBand)); L.push(`${none.length} of ${N} cells.`, '', '| cell | k | control risk | theta | tau | allocation | best coverage with failures at most 1% | lowest failure rate |', '|---|---|---|---|---|---|---|---|');
for (const c of none) { const ok = Object.entries(c.js).filter(([, s]) => s.fail <= 0.01).sort((a, b) => Math.abs(a[1].coverage - 0.95) - Math.abs(b[1].coverage - 0.95))[0], lf = Object.entries(c.js).sort((a, b) => a[1].fail - b[1].fail)[0];
  L.push(`| ${c.cell.id} | ${c.cell.k} | ${c.cell.p0} | ${c.cell.theta.toFixed(2)} | ${c.cell.tau} | 1:${c.cell.alloc} | ${ok ? ok[0] + ' ' + f3(ok[1].coverage) : 'none'} | ${lf[0]} ${f3(lf[1].fail)} |`); }
out.noneInBand = none.map((c) => c.cell.id);
fs.writeFileSync(path.join(dir, `results${tag}.json`), JSON.stringify(out)); fs.writeFileSync(path.join(dir, `RESULTS-tables${tag}.md`), L.join('\n') + '\n');
console.log(L.slice(0, 22).join('\n'));
