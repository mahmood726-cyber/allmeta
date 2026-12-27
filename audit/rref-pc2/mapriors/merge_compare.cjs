// Merges compare_results_p*.json (parts of compare.cjs run on configuration ranges in parallel) into compare_results.json / compare_summary.txt.
//   node audit/rref-pc2/mapriors/merge_compare.cjs
'use strict';
const fs = require('fs'), path = require('path');
const parts = fs.readdirSync(__dirname).filter(f => /^compare_results_p\d+\.json$/.test(f)).sort();
let rows = [], versions = null; for (const f of parts) { const j = JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8')); rows = rows.concat(j.rows); versions = j.versions; }
rows.sort((a, b) => a.index - b.index);
const all = rows.flatMap(r => r.checks.map(x => ({ id: r.id, index: r.index, flag: r.oracleFlag, ...x })));
const agg = f => { const x = all.filter(f); return { n: x.length, ok: x.filter(y => y.ok).length, maxAbsZ: Math.max(0, ...x.filter(y => y.z != null).map(y => Math.abs(y.z))) }; };
const byName = {}; all.forEach(x => { const k = x.scope + ' ' + x.name.replace(/(\.w|\.p1_|\.p2_)\d/, '$1#'); const b = (byName[k] ||= { n: 0, ok: 0, maxRel: 0 }); b.n++; b.ok += x.ok ? 1 : 0; b.maxRel = Math.max(b.maxRel, x.relDiff); });
const failingConfigs = {}; all.filter(x => !x.ok).forEach(x => { (failingConfigs[x.scope + ' ' + x.name.replace(/(\.w|\.p1_|\.p2_)\d/, '$1#')] ||= new Set()).add(x.id); });
const summary = { configurations: rows.length, compared: rows.filter(r => r.status === 'compared').length, notCompared: rows.filter(r => r.status !== 'compared').map(r => r.id + ': ' + r.status),
  oracleFlagged: rows.filter(r => r.oracleFlag).map(r => r.id + ' ' + r.oracleFlag), B1: agg(x => x.scope === 'B1'), A2: agg(x => x.scope === 'A2'), byCheck: byName,
  configsWithAFailurePerCheck: Object.fromEntries(Object.entries(failingConfigs).map(([k, v]) => [k, v.size])) };
fs.writeFileSync(path.join(__dirname, 'compare_results.json'), JSON.stringify({ versions, summary, rows }, null, 1));
const w = (sc, n) => all.filter(x => x.scope === sc && (sc === 'B1' ? x.z != null : true)).sort((a, b) => sc === 'B1' ? Math.abs(b.z) - Math.abs(a.z) : b.relDiff - a.relDiff).slice(0, n);
const lines = [JSON.stringify(summary, null, 1), '', 'worst B1 (|z| = |page - R| / MCSE_R):', ...w('B1', 12).map(x => `  ${x.id} ${x.name}: page ${x.page.toPrecision(6)} R ${x.R.toPrecision(6)} z=${x.z.toFixed(2)}`),
  '', 'worst A2 (relative difference, tolerance in brackets):', ...w('A2', 15).map(x => `  ${x.id} ${x.name}: page ${x.page} R ${x.R} rel ${x.relDiff.toExponential(2)} [${x.tol}]`)];
fs.writeFileSync(path.join(__dirname, 'compare_summary.txt'), lines.join('\n') + '\n'); console.log(lines.join('\n'));
