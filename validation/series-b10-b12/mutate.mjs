// Planted-defect test. usage: node mutate.mjs <target-id> ; see PROTOCOL.md section 3.
import { readFileSync, writeFileSync, mkdirSync, accessSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const SEED = 20261219;
const T = {
  'bucher': ['bucher/contrast-engine.js', 60],
  'nma-global-inconsistency': ['nma-global-inconsistency/index.html', 60],
  'bayesian-nma': ['bayesian-nma/index.html', 60],
  'nmi': ['shared/nmi.js', 60],
  'multi-outcome-nma': ['shared/multi-outcome-nma.js', 60],
  'cross-network': ['shared/cross-network-synthesis.js', 60],
  'transitivity': ['shared/transitivity-v1.js', 60],
  'living-rob-pool': ['shared/living-rob-pool.js', 60],
  'everything-model': ['shared/everything-model.js', 60],
  'cross-design': ['shared/cross-design.js', 60],
  'living-meta': ['living-meta/living-meta-complete.html', 25],
  'grade-sof': ['shared/integrity-panel-v1.js', 60],
};
const id = process.argv[2]; const [file, N] = T[id];
// Sample canonical lines on every platform; retain the original bytes for restoration.
const src = readFileSync(file, 'utf8'); const lines = src.replace(/\r\n?/g, '\n').split('\n');
const tests = [`hub/shared/tests/unit/${id}-r-validation.test.mjs`, ...(process.env.SUPP ? ['hub/shared/tests/unit/ci-limits-b10-b11.test.mjs'] : [])];
// Node may ignore a missing test path when another path exists. Check every
// selected file, then require the exact test command to pass before any mutation.
try { for (const test of tests) accessSync(test); }
catch (error) { throw new Error(`Unmodified baseline unavailable: ${error.message}`); }
const testArgs = ['--test', ...tests];
const testOptions = { timeout: 120000, encoding: 'utf8' };
const baseline = spawnSync('node', testArgs, testOptions);
if (baseline.error || baseline.status !== 0) {
  throw new Error(`Unmodified baseline failed; no mutants or results written.\n${baseline.error?.message || ''}\n${baseline.stdout || ''}${baseline.stderr || ''}`);
}
let rng = SEED; const rnd = () => (rng = (rng * 1664525 + 1013904223) >>> 0) / 2 ** 32;
// restrict to script content for html
let lo = 0, hi = lines.length;
const inScript = new Array(lines.length).fill(file.endsWith('.js'));
if (file.endsWith('.html')) { let on = false; lines.forEach((l, i) => { if (/<script(?![^>]*src=)[^>]*>/.test(l)) on = true; inScript[i] = on; if (/<\/script>/.test(l)) on = false; }); }
const skip = /^\s*(\/\/|\*|\/\*)|document\.|innerHTML|textContent|style\.|classList|console\.|toFixed|\.toLocale|template|`/;
const ops = [
  [/ \+ /, ' - '], [/ - /, ' + '], [/ \* /, ' / '], [/ \/ (?!\/)/, ' * '],
  [/ <= /, ' < '], [/ < /, ' <= '], [/ >= /, ' > '], [/ > /, ' >= '],
  [/Math\.min\(/, 'Math.max('], [/Math\.max\(/, 'Math.min('],
];
const sites = [];
// Mask literals and comments across lines before looking for operators/constants.
// Preserve offsets; non-whitespace masking cannot create an operator match that
// was not in the source. Templates (including interpolations) stay out of scope.
const codeLines = lines.map((l, i) => inScript[i] ? l : '').join('\n')
  .replace(/"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
    token => token.replace(/[^\n]/g, '\0')).split('\n');
lines.forEach((l, i) => {
  if (!inScript[i] || skip.test(l) || /['"].*[+*<>-].*['"]/.test(l) && !/[=(,]\s*[\w.]+\s*[+*<>-]/.test(l)) return;
  const code = codeLines[i];
  for (const [re, rep] of ops) { const m = re.exec(code); if (m) sites.push({ line: i, idx: m.index, len: m[0].length, rep, desc: m[0].trim() + ' -> ' + rep.trim() }); }
  const nre = /(?<![\w.$'"\[])(\d+(\.\d+)?)(?![\w.'"\]e])/g; let m;
  while ((m = nre.exec(code))) { const v = +m[1]; if (/^\s*(case|\[)/.test(code.slice(0, m.index))) continue; sites.push({ line: i, idx: m.index, len: m[0].length, rep: Number.isInteger(v) ? String(v + 1) : String(+(v * 1.1).toPrecision(6)), desc: `const ${m[0]} -> ${Number.isInteger(v) ? v + 1 : +(v * 1.1).toPrecision(6)}` }); }
});
for (let i = sites.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [sites[i], sites[j]] = [sites[j], sites[i]]; }
const pick = sites.slice(0, N);
const sourceSha256 = createHash('sha256').update(lines.join('\n')).digest('hex');
const res = { id, file, sourceSha256, candidateSites: sites.length, mutants: [] };
try {
  for (const s of pick) {
    const ls = lines.slice(); const L = ls[s.line];
    ls[s.line] = L.slice(0, s.idx) + s.rep + L.slice(s.idx + s.len);
    writeFileSync(file, ls.join('\n'));
    const syn = file.endsWith('.js') ? spawnSync('node', ['--check', file]) : { status: 0 };
    let status;
    if (syn.status !== 0) status = 'syntax';
    else { const r = spawnSync('node', testArgs, testOptions); status = r.error ? 'killed' : r.status === 0 ? 'survived' : 'killed'; }
    res.mutants.push({ line: s.line + 1, change: s.desc, status, text: L.trim().slice(0, 140) });
  }
} finally { writeFileSync(file, src); }
const c = k => res.mutants.filter(m => m.status === k).length;
res.killed = c('killed'); res.survived = c('survived'); res.syntax = c('syntax');
mkdirSync('validation/series-b10-b12/results', { recursive: true });
writeFileSync(`validation/series-b10-b12/results/${process.env.SUPP ? 'mutation-supp-' : 'mutation-'}${id}.json`, JSON.stringify(res, null, 1));
console.log(id, 'sites', sites.length, 'run', pick.length, 'killed', res.killed, 'survived', res.survived, 'syntax', res.syntax);
