// The pre-declared test of the repaired suggested analysis (PROTOCOL.md, "Repair of the suggested analysis").
// node fresh-score.cjs --old DIR --new DIR   -> fresh-results.json, RESULTS-fresh.md   (first repair)
// node fresh-score.cjs --old DIR --v1 DIR --new DIR --last 1   -> last-results.json, RESULTS-last.md   (second and last repair)
// DIR/old: run.cjs on the benchmarked commit (suggested = old rule, plus R's defaults); DIR/new: suggested from the repaired page code.
'use strict';
const fs = require('fs'), path = require('path');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const val = (x) => x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : x == null ? NaN : x;
function load(dir, rename) { const cells = {};
  for (const f of fs.readdirSync(dir)) { if (!/^cell-/.test(f)) continue; const r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), C = cells[r.cell.id] = cells[r.cell.id] || { cell: r.cell, m: {} };
    for (const [n, M] of Object.entries(r.methods)) C.m[rename(n)] = M.est.map((e, i) => [val(e), val(M.lo[i]), val(M.hi[i])]); }
  return cells; }
const LAST = !!arg('last', null), O = load(arg('old'), (n) => n === 'suggested' ? 'suggested_old' : n), N = load(arg('new'), (n) => n === 'suggested' ? 'suggested_repaired' : n), V1 = LAST ? load(arg('v1'), (n) => n === 'suggested' ? 'suggested_v1' : n) : null;
function score(reps, truth) { let n = 0, ok = 0, sb = 0, cov = 0; const w = [];
  for (const r of reps) { n++; if (!(isFinite(r[0]) && isFinite(r[1]) && isFinite(r[2]))) continue; ok++; sb += r[0] - truth; if (r[1] <= truth && truth <= r[2]) cov++; w.push(r[2] - r[1]); }
  w.sort((a, b) => a - b); return { n, fail: 1 - ok / n, bias: sb / ok, coverage: cov / ok, width: w[Math.floor(w.length / 2)] }; }
const inBand = (s) => s.coverage >= 0.93 && s.coverage <= 0.97 && s.fail <= 0.01;
const ARMS = ['suggested_repaired'].concat(LAST ? ['suggested_v1'] : [], ['suggested_old', 'iv_reml_wald', 'emu_metabin_common', 'emu_metabin_random', 'iv_reml_hk', 'emu_metabin_random_hk']);
const NAME = { suggested_repaired: LAST ? 'allmeta suggested analysis, second repair' : 'allmeta suggested analysis, repaired', suggested_v1: 'allmeta suggested analysis, first repair', suggested_old: 'allmeta suggested analysis, before', iv_reml_wald: 'R metafor rma() default', emu_metabin_common: 'R meta metabin() default, common', emu_metabin_random: 'R meta metabin() default, random', iv_reml_hk: 'R metafor rma(test = "knha") (an option)', emu_metabin_random_hk: 'R meta metabin(method.random.ci = "HK") (an option)' };
const out = { sets: {}, cells: [] }, md = [LAST ? '# Last fresh test: the second repair of the suggested analysis' : '# Fresh test of the repaired suggested analysis', '', 'Made by `fresh-score.cjs`. "In band": 95% interval coverage 0.93 to 0.97 and no answer in at most 1% of datasets. The R arms are the engines and emulations that agreed with real R to 1e-3 on 14,400 datasets (RESULTS.md); real R was not rerun here.', ''];
for (const [set, test, reps] of (LAST ? [['a', (id) => id <= 144, 'the 144 first settings, repetitions 1501 to 2500 (never used before)'], ['b', (id) => id >= 3001, '48 further settings (ids 3001 to 3048), 1,000 repetitions']] : [['a', (id) => id <= 144, 'the 144 first settings, repetitions 501 to 1500 (not used to choose the repair)'], ['b', (id) => id >= 2001, '48 new settings (ids 2001 to 2048), 1,000 repetitions']])) {
  const ids = Object.keys(O).map(Number).filter(test).sort((a, b) => a - b), S = out.sets[set] = { what: reps, cells: ids.length, arms: {} };
  for (const a of ARMS) { const T = S.arms[a] = { inBand: 0, below90: 0, above99: 0, min: 1, minCell: null, maxFail: 0, medianWidth: [] };
    for (const id of ids) { const C = (a === 'suggested_repaired' ? N : a === 'suggested_v1' ? V1 : O)[id]; if (!C || !C.m[a]) throw new Error('missing ' + a + ' ' + id); const s = score(C.m[a], C.cell.theta);
      out.cells.push({ id, arm: a, ...s }); if (inBand(s)) T.inBand++; if (s.coverage < 0.9) T.below90++; if (s.coverage > 0.99) T.above99++; if (s.coverage < T.min) { T.min = s.coverage; T.minCell = id; } T.maxFail = Math.max(T.maxFail, s.fail); T.medianWidth.push(s.width); }
    T.medianWidth.sort((x, y) => x - y); T.medianWidth = T.medianWidth[Math.floor(T.medianWidth.length / 2)]; }
  md.push('## ' + reps, '', '| Analysis | settings in band (of ' + ids.length + ') | coverage under 0.90 | coverage over 0.99 | lowest coverage (setting) | most datasets without an answer | median interval width (log odds ratio) |', '|---|---|---|---|---|---|---|');
  for (const a of ARMS) { const T = S.arms[a]; md.push('| ' + NAME[a] + ' | ' + T.inBand + ' | ' + T.below90 + ' | ' + T.above99 + ' | ' + T.min.toFixed(3) + ' (' + T.minCell + ') | ' + (100 * T.maxFail).toFixed(1) + '% | ' + T.medianWidth.toFixed(2) + ' |'); }
  md.push(''); }
const need = { a: 10, b: 4 }, R3 = ['iv_reml_wald', 'emu_metabin_common', 'emu_metabin_random']; out.pass = {};
for (const set of ['a', 'b']) { const A = out.sets[set].arms, me = A.suggested_repaired; out.pass[set] = R3.every((r) => me.inBand - A[r].inBand >= need[set] && me.min > A[r].min); }
out.pass.all = out.pass.a && out.pass.b;
md.push('## The rule fixed beforehand', '', 'Pass = in band in at least 10 more of the 144 and at least 4 more of the 48 settings than each of R\'s three defaults, with a higher lowest coverage than each.', '', 'First set: ' + (out.pass.a ? 'met' : 'NOT met') + '. New settings: ' + (out.pass.b ? 'met' : 'NOT met') + '. Overall: ' + (out.pass.all ? 'PASS' : 'FAIL') + '.', '');
const HK = 'emu_metabin_random_hk'; out.vsOption = {}; for (const set of ['a', 'b']) { const A = out.sets[set].arms; out.vsOption[set] = { inBand: A.suggested_repaired.inBand - A[HK].inBand, min: A.suggested_repaired.min - A[HK].min }; }
fs.writeFileSync(path.join(__dirname, LAST ? 'last-results.json' : 'fresh-results.json'), JSON.stringify(out)); fs.writeFileSync(path.join(__dirname, LAST ? 'RESULTS-last.md' : 'RESULTS-fresh.md'), md.join('\n')); console.log(md.join('\n'));
