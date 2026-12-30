// Planted-defect test. usage: node mutate.mjs <target-id> ; see PROTOCOL.md section 3.
import { readFileSync, writeFileSync, mkdirSync, accessSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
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
const id = process.argv[2]; const [file, N0] = T[id];
// 26 Dec 2026: N=all mutates every candidate site; PAGE_TESTS=1 runs every unit test of the page (see PAGE_TESTS below).
const N = process.env.N === 'all' ? Infinity : Number(process.env.N || N0);
const PAGE_TESTS = {
  // 28 Dec 2026: the four B4 pages, every unit test that runs the mutated file (cheapest first).
  'bucher': ['b4-missed-bucher', 'bucher-r-validation', 'real-networks-r-validation', 'nma-pkg-bugs-a-frequentist'],
  'nma-global-inconsistency': ['b4-missed-global', 'nma-global-inconsistency-r-validation', 'bt5-ngi-i2-df0', 'ngi-tau2-audit4', 'ngi-upper-tail', 'rbug-nm-core-nma-global-residual-unit', 'real-networks-r-validation', 'b12-network-review', 'nma-pkg-bugs-a-frequentist'],
  'bayesian-nma': ['b4-missed-ranking', 'bayesian-nma-r-validation', 'brms-bench-c-fix-nma-pair-keys', 'rbug-nm-comp-fix-bayesian-nma-names-handoff', 'real-networks-r-validation', 'nma-pkg-bugs-b-bnma-copy-contrasts', 'nma-pkg-bugs-b-bnma-input-guards', 'b12-network-review', 'nma-pkg-bugs-b-bnma-direction', 'csv-formula-guard-all-writers', 'robma-bench-c-fix-bayesian-nma-rank-prob-display', 'nma-pkg-bugs-b-bnma-no-heterogeneity-info', 'ranking-quick-vs-mcmc', 'nma-pkg-bugs-b-bnma-baseline-prior'],
  'transitivity': ['b4-missed-transitivity', 'transitivity-r-validation', 'transitivity-example-audit7', 'transitivity-labels-notscreened', 'bt5-transitivity-misread', 'bt5-transitivity-quote', 'b10-judgement-rationale', 'referee-input-notes', 'csv-formula-guard-all-writers'],
  'living-rob-pool': ['living-rob-pool-r-validation', 'b11-planted-gaps-rob', 'living-rob-pool-sensitivity', 'living-rob-pool-dates', 'living-rob-pool-labels-dates', 'living-rob-pool-parser', 'b11-planted-gaps-new-features'],
  'cross-design': ['cross-design-r-validation', 'b11-planted-gaps-cross-design', 'cross-design-prior', 'pi-audit-round2'],
  'everything-model': ['everything-model-r-validation', 'b11-planted-gaps-everything-model', 'everything-model-input-reading', 'everything-model-outcomevar', 'everything-model-precise-studies', 'everything-model-r-audit7', 'everything-model-tau2-scale', 'everything-model-outcomevar-global', 'b11-planted-gaps-new-features'],
};
// Sample canonical lines on every platform; retain the original bytes for restoration.
const src = readFileSync(file, 'utf8'); const lines = src.replace(/\r\n?/g, '\n').split('\n');
const tests = [...(process.env.PAGE_TESTS ? PAGE_TESTS[id].filter(t => !(process.env.NO_NEW && t.startsWith('b11-planted')) && existsSync(`hub/shared/tests/unit/${t}.test.mjs`)) : [`${id}-r-validation`]).map(t => `hub/shared/tests/unit/${t}.test.mjs`), ...(process.env.SUPP ? ['hub/shared/tests/unit/ci-limits-b10-b11.test.mjs'] : [])];
// Node may ignore a missing test path when another path exists. Check every
// selected file, then require the exact test command to pass before any mutation.
try { for (const test of tests) accessSync(test); }
catch (error) { throw new Error(`Unmodified baseline unavailable: ${error.message}`); }
const testArgs = ['--test', ...tests];
// 26 Dec 2026: with PAGE_TESTS the files run one after another and stop at the first failure (same kill verdict, less time).
const runTests = () => { if (!process.env.PAGE_TESTS) return spawnSync('node', testArgs, testOptions);
  let r; for (const t of tests) { r = spawnSync('node', ['--test', t], testOptions); if (r.error || r.status !== 0) return r; } return r; };
const testOptions = { timeout: 120000, encoding: 'utf8' };
const baseline = runTests();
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
// Use Playwright's bundled Babel parser from the existing test installation.
// Parsing distinguishes regexp literals from division in their JS context; a
// quote or comment delimiter inside a regexp cannot swallow executable code.
const { babelParse } = createRequire(new URL('../../hub/shared/tests/package.json', import.meta.url))('playwright/lib/transform/babelBundle');
const codeSource = lines.map((l, i) => inScript[i] ? l : '').join('\n')
  .replace(/<\/?script\b[^>]*>/gi, tag => tag.replace(/[^\n]/g, ' '));
const masked = codeSource.split('');
function maskLiterals(node) {
  if (!node || typeof node.type !== 'string') return;
  if (['StringLiteral', 'DirectiveLiteral', 'RegExpLiteral', 'TemplateLiteral', 'CommentLine', 'CommentBlock'].includes(node.type)) {
    // Preserve UTF-16 offsets and line breaks. Mask whole templates, including
    // nested interpolations, and use non-whitespace to avoid new operator sites.
    for (let i = node.start; i < node.end; i++) if (masked[i] !== '\n') masked[i] = '\0';
    return;
  }
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(maskLiterals);
    else if (value && typeof value === 'object') maskLiterals(value);
  }
}
// Malformed or unsupported JavaScript aborts before any mutation/result write.
maskLiterals(babelParse(codeSource, file, true));
const codeLines = masked.join('').split('\n');
lines.forEach((l, i) => {
  if (!inScript[i] || skip.test(l) || /['"].*[+*<>-].*['"]/.test(l) && !/[=(,]\s*[\w.]+\s*[+*<>-]/.test(l)) return;
  const code = codeLines[i];
  for (const [re, rep] of ops) { const m = re.exec(code); if (m) sites.push({ line: i, idx: m.index, len: m[0].length, rep, desc: m[0].trim() + ' -> ' + rep.trim() }); }
  const nre = /(?<![\w.$'"\[])(\d+(\.\d+)?)(?![\w.'"\]e])/g; let m;
  while ((m = nre.exec(code))) { const v = +m[1]; if (/^\s*(case|\[)/.test(code.slice(0, m.index))) continue; sites.push({ line: i, idx: m.index, len: m[0].length, rep: Number.isInteger(v) ? String(v + 1) : String(+(v * 1.1).toPrecision(6)), desc: `const ${m[0]} -> ${Number.isInteger(v) ? v + 1 : +(v * 1.1).toPrecision(6)}` }); }
});
for (let i = sites.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [sites[i], sites[j]] = [sites[j], sites[i]]; }
// 26 Dec 2026: ONLY=<earlier result json> reruns only the sites that survived there (same line, column and change).
let chosen = sites;
if (process.env.ONLY) { const prev = JSON.parse(readFileSync(process.env.ONLY, 'utf8')); const keep = new Set(prev.mutants.filter(m => m.status === 'survived').map(m => `${m.line}:${m.col}:${m.change}`)); chosen = sites.filter(x => keep.has(`${x.line + 1}:${x.idx + 1}:${x.desc}`)); }
// 28 Dec 2026: SHARD=i/n runs every n-th chosen site from i (use one worktree a shard and join the files).
const [shard, shards] = (process.env.SHARD || '0/1').split('/').map(Number);
const pick = chosen.slice(0, N).filter((_, i) => i % shards === shard);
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
    else { const r = runTests(); status = r.error ? 'killed' : r.status === 0 ? 'survived' : 'killed'; }
    res.mutants.push({ line: s.line + 1, col: s.idx + 1, change: s.desc, status, text: L.trim().slice(0, 140) });
  }
} finally { writeFileSync(file, src); }
const c = k => res.mutants.filter(m => m.status === k).length;
res.killed = c('killed'); res.survived = c('survived'); res.syntax = c('syntax');
mkdirSync('validation/series-b10-b12/results', { recursive: true });
writeFileSync(`validation/series-b10-b12/results/${process.env.OUT_PREFIX || (process.env.SUPP ? 'mutation-supp-' : 'mutation-')}${id}.json`, JSON.stringify(res, null, 1));
console.log(id, 'sites', sites.length, 'run', pick.length, 'killed', res.killed, 'survived', res.survived, 'syntax', res.syntax);
