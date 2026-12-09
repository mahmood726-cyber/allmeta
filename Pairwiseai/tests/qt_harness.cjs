// QT_FIX_PROTOCOL.md: runs each live Pairwise Pro build's OWN Student-t quantile (qt) and CDF (pt) on the grid of
// tests/qt_r460.json and prints the values as JSON. qt, pt and every function they call (found by name, recursively,
// in the same file) are extracted from the build and run in a Node vm sandbox; nothing is borrowed from another build.
// When a name is declared more than once at the start of a line, the LAST declaration is used (later declarations
// win for page-global functions); the duplicates are reported under `dups`.
//
// PLANT=P1|P2|P3|P4 applies a pre-registered mutation (protocol "Planted defects") to the source of the build named
// in PLANT_BUILD before it is run; the output then carries `plant_applied` so a test can refuse a no-op mutation.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.resolve(__dirname, '..');
const BUILDS = ['app.js', 'app.min.js', 'TruthCert-PairwisePro-v1.0-bundle.html', 'TruthCert-PairwisePro-v1.0-dist.html',
  'TruthCert-PairwisePro-v1.0-min.html', 'TruthCert-PairwisePro-v1.0-optimized.html', 'pairwise-pro-v2_2_evalue (5).html'];
const R = JSON.parse(fs.readFileSync(path.join(__dirname, 'qt_r460.json'), 'utf8'));
const GLOBALS = new Set(['Math', 'Number', 'isFinite', 'isNaN', 'Array', 'Object', 'Error', 'String', 'parseFloat',
  'parseInt', 'if', 'for', 'while', 'return', 'function', 'switch', 'catch']);

// End index (exclusive) of the function declaration starting at i: brace matching that skips strings and comments.
function endOf(t, i) {
  const j = t.indexOf('{', t.indexOf(')', i));
  let d = 0, q = null;
  for (let k = j; k < t.length; k++) {
    const c = t[k];
    if (q) { if (c === '\\') { k++; continue; } if (c === q) q = null; continue; }
    if (c === '/' && t[k + 1] === '/') { k = t.indexOf('\n', k); if (k < 0) return -1; continue; }
    if (c === '/' && t[k + 1] === '*') { k = t.indexOf('*/', k + 2) + 1; if (k <= 0) return -1; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}') { d--; if (d === 0) return k + 1; }
  }
  return -1;
}

// All declarations of `name` that parse on their own. A copy embedded in a string (e.g. a Web Worker blob written
// with escaped "\n") does not parse and is skipped.
function decls(t, name) {
  const re = new RegExp('(?<![\\w$.])function ' + name + '\\s*\\(', 'g');
  const out = [];
  for (const m of t.matchAll(re)) {
    const e = endOf(t, m.index);
    if (e < 0) continue;
    const s = t.slice(m.index, e);
    try { new vm.Script(s); out.push(s); } catch (_) { /* not a standalone declaration */ }
  }
  return out;
}

function collect(t, roots) {
  const src = new Map(), dups = {};
  const todo = [...roots];
  while (todo.length) {
    const n = todo.pop();
    if (src.has(n)) continue;
    const all = decls(t, n);
    if (!all.length) { if (roots.includes(n)) throw new Error('function ' + n + ' not found'); continue; }
    if (new Set(all).size > 1) dups[n] = all.length;
    const s = all[all.length - 1];
    src.set(n, s);
    for (const m of s.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)) {
      if (!GLOBALS.has(m[1]) && !src.has(m[1]) && m[1] !== n) todo.push(m[1]);
    }
  }
  return { src, dups };
}

// Pre-registered planted defects (QT_FIX_PROTOCOL.md). Each returns the mutated source text, or null if it cannot apply.
const PLANTS = {
  // P1: the pre-fix betainc + pt of the affected builds (verbatim, tests/qt_prefix_source.js.txt), declared after
  // the build's own functions so they replace them.
  P1: (code) => code + '\n' + fs.readFileSync(path.join(__dirname, 'qt_prefix_source.js.txt'), 'utf8'),
  // P2: z for t.
  P2: (code) => code + '\nfunction qt(p, df) { return qnorm(p); }',
  // P3: Lentz continued fraction started at f = c = 1 instead of f = c = tiny.
  P3: (code) => code.includes('let f = 1e-30;') ? code.replace('let f = 1e-30;', 'let f = 1;') : null,
  // P4: off-by-one df inside the Newton iteration of qt.
  P4: (code) => code.includes('pt(x, df) - p') ? code.replace('pt(x, df) - p', 'pt(x, df + 1) - p')
    .replace('dt(x, df)', 'dt(x, df + 1)') : null
};

function run(build) {
  const text = fs.readFileSync(path.join(root, build), 'utf8');
  const { src, dups } = collect(text, ['qt', 'pt']);
  let code = [...src.values()].join('\n');
  const res = { deps: [...src.keys()].sort(), dups, shared: [] };
  if (process.env.PLANT && process.env.PLANT_BUILD === build) {
    const mutated = PLANTS[process.env.PLANT](code);
    res.plant_applied = mutated !== null && mutated !== code;
    if (mutated !== null) code = mutated;
  }
  const sb = { Math, Number, isFinite, isNaN, NaN, Infinity, Array, Object, Error, TypeError, RangeError, JSON,
    Float64Array, Map, Set, Symbol, console: { log() {}, warn() {}, error() {}, info() {} } };
  sb.window = sb; sb.self = sb; sb.globalThis = sb;
  const ctx = vm.createContext(sb);
  // An HTML build's functions may call the shared engines it loads (e.g. AlmTail, AlmStats): load those, in page order.
  for (const m of text.matchAll(/<script src="\.\.\/shared\/([\w.-]+\.js)"/g)) {
    const f = path.join(root, '..', 'shared', m[1]);
    try { vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f }); res.shared.push(m[1]); }
    catch (_) { /* a DOM-dependent shared script; qt/pt do not need it, and a missing one shows up as an error below */ }
  }
  vm.runInContext(code + '\nthis.__qt = qt; this.__pt = pt;', ctx, { filename: build });
  res.qt = R.df.map(d => R.p.map(p => ctx.__qt(p, d)));
  res.pt = R.df.map(d => R.x.map(x => ctx.__pt(x, d)));
  return res;
}

const out = {};
for (const b of (process.env.ONLY ? [process.env.ONLY] : BUILDS)) {
  try { out[b] = run(b); } catch (e) { out[b] = { error: String(e && e.message || e) }; }
}
process.stdout.write(JSON.stringify(out));
