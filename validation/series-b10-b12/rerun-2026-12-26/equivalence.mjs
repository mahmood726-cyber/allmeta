// usage: node equiv.mjs <worktree> <resultJson> <targetFile relative> <battery module> ; writes <resultJson>.equiv.json
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const [wt, resPath, battery] = process.argv.slice(2);
const res = JSON.parse(readFileSync(resPath, 'utf8')); const file = wt + '/' + res.file;
const orig = readFileSync(file, 'utf8'); const lines = orig.replace(/\r\n?/g, '\n').split('\n');
const { run } = await import(battery);
function loadFresh(src) { const m = { exports: {} }; new Function('module', 'exports', 'require', 'globalThis', 'window', src).call(null, m, m.exports, createRequire(file), globalThis, undefined); return m.exports; }
function deepDiff(a, b, path = '', out = { max: 0, where: '', struct: false, iter: false }) {
  if (typeof a === 'number' && typeof b === 'number') { if (Number.isNaN(a) && Number.isNaN(b)) return out; if (!Number.isFinite(a) || !Number.isFinite(b)) { if (a !== b) { out.struct = true; out.where = out.where || path; } return out; } const d = a === b ? 0 : Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b)); if (d > out.max) { out.max = d; out.where = path; } return out; }
  if (a && b && typeof a === 'object' && typeof b === 'object') { const ks = new Set([...Object.keys(a), ...Object.keys(b)]); for (const k of ks) { if (k === 'n_iter') { if (a[k] !== b[k]) out.iter = true; continue; } deepDiff(a[k], b[k], path + '.' + k, out); } return out; }
  if (a !== b) { out.struct = true; out.where = out.where || path; } return out;
}
const base = run(loadFresh(orig));
const out = [];
for (const m of res.mutants) {
  if (m.status !== 'survived') continue;
  const L = lines[m.line - 1]; const [from, to] = [m.change.split(' -> ')[0], m.change.split(' -> ')[1]];
  let rep, len; if (m.change.startsWith('const ')) { const [a, b] = m.change.slice(6).split(' -> '); len = a.length; rep = b; } else { const a = m.change.split(' -> ')[0]; const ops = { '+': ' + ', '-': ' - ', '*': ' * ', '/': ' / ', '<=': ' <= ', '<': ' < ', '>=': ' >= ', '>': ' > ', 'Math.min(': 'Math.min(', 'Math.max(': 'Math.max(' }; len = (ops[a] ?? a).length; rep = ops[m.change.split(' -> ')[1]] ?? m.change.split(' -> ')[1]; }
  const ls = lines.slice(); ls[m.line - 1] = L.slice(0, m.col - 1) + rep + L.slice(m.col - 1 + len); let d;
  try { const got = run(loadFresh(ls.join('\n'))); d = deepDiff(base, got); } catch (e) { d = { max: Infinity, where: 'threw ' + e.message.slice(0, 60), struct: true }; }
  const n0 = base.__n_iter || []; out.push({ line: m.line, col: m.col, change: m.change, maxRelDiff: d.max, structural: d.struct, iterationCountDiffers: !!d.iter, where: d.where });
}
writeFileSync(resPath.replace('.json', '.equiv.json'), JSON.stringify(out, null, 1));
const affected = out.filter(o => o.maxRelDiff > 1e-9 || o.structural);
console.log(res.id, 'survivors', out.length, 'output unchanged (<=1e-9) on the battery:', out.length - affected.length, 'changed:', affected.length);
for (const a of affected) console.log(' ', a.line + ':' + a.col, a.change, a.maxRelDiff.toExponential(2), a.structural ? 'STRUCT' : '', a.where);
