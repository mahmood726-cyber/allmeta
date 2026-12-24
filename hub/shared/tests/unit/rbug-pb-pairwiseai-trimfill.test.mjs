// Pairwiseai trim and fill (Pairwiseai/app.js, also inline in "Pairwiseai/pairwise-pro-v2_2_evalue (5).html").
// Classes P6 (direction: mirror test) and P15 (trim and fill: side, estimator, ties) of the publication-bias R
// package review. This engine is the app's own algorithm, not a port of metafor (Truthcert1 has since been ported).
//   - mirror test: the same studies with every effect negated must give the same k0 and the negated estimate;
//   - an exactly symmetric funnel has no missing studies (L0: Sr = k(k+1)/4, so L0 = 0);
//   - the result labelled "R0" (the default) or "L0" should be that Duval-Tweedie estimator.
// Reference: metafor 4.8-0 in webR, trimfill(rma(te, sei = se, method = "REML"), estimator = "L0" | "R0")
// (rbug-pb-pairwiseai-trimfill.R -> rbug-pb-pairwiseai-trimfill.json); the mirror and symmetry tests need no reference.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const reference = JSON.parse(read('hub/shared/tests/unit/rbug-pb-pairwiseai-trimfill.json'));

// trimAndFill from a page source, with the top-level functions and constants it needs.
function load(file) {
  const src = read(file);
  const fn = (name) => {
    const m = new RegExp('(^|\\n)[ \\t]*function ' + name + '\\(').exec(src);
    if (!m) return null;
    let i = m.index + m[0].length, depth = 1;
    while (depth) { const ch = src[i++]; if (ch === '(') depth++; else if (ch === ')') depth--; }
    i = src.indexOf('{', i); let d = 0, j = i;
    do { const ch = src[j++]; if (ch === '{') d++; else if (ch === '}') d--; } while (d);
    return src.slice(m.index, j);
  };
  const decl = (name) => {
    const m = new RegExp('\\n[ \\t]*(const|let|var) ' + name + '\\s*=\\s*').exec(src);
    if (!m) throw Error(file + ': cannot find ' + name);
    const i = m.index + m[0].length;
    if (src[i] === '{' || src[i] === '[') { let d = 0, j = i; do { const ch = src[j++]; if (ch === '{' || ch === '[') d++; else if (ch === '}' || ch === ']') d--; } while (d); return src.slice(m.index, j) + ';'; }
    return src.slice(m.index, src.indexOf('\n', i));
  };
  const make = () => { const c = vm.createContext({ Math, Number, isFinite, console: { log() {}, warn() {}, error() {} } }); c.window = c; c.globalThis = c;
    for (const f of ['shared/upper-tail.js', 'shared/ma-core.js']) vm.runInContext(read(f), c); return c; };
  const parts = [fn('trimAndFill')];
  assert.ok(parts[0], file + ' has a trimAndFill function');
  let ctx = null;
  // A function the engine reaches only for some inputs is added when it is first missed.
  const call = (y, v, side, estimator) => {
    for (let tries = 0; tries < 120; tries++) {
      if (!ctx) { ctx = make(); vm.runInContext(parts.join('\n'), ctx); }
      try { ctx.__a = [y, v, side, estimator]; return vm.runInContext('trimAndFill(__a[0], __a[1], __a[2], __a[3])', ctx); }
      catch (e) { const m = /(\w+) is not defined/.exec(e.message); if (!m) throw e; const f = fn(m[1]); if (f) parts.push(f); else parts.unshift(decl(m[1])); ctx = null; }
    }
    throw Error(file + ': could not resolve the engine dependencies');
  };
  return (y, se, side = 'auto', estimator = 'R0') => { const r = call(y, se.map((s) => s * s), side, estimator); return { k0: r.k0_imputed, side: r.side, estimate: r.adjusted.effect }; };
}

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const r = rng(2026), fresh = [];
for (let i = 0; i < 40; i++) {
  const k = 6 + (i % 5) * 5, y = [], se = [];
  for (let j = 0; j < k; j++) { const s = +(0.05 + 0.4 * r()).toFixed(3); se.push(s); y.push(+(0.3 + [1, -1, 2, 0][i % 4] * 0.8 * s + (0.2 + s) * (r() + r() + r() - 1.5)).toFixed(3)); }
  fresh.push({ y, se });
}

for (const file of ['Pairwiseai/app.js', 'Pairwiseai/pairwise-pro-v2_2_evalue (5).html']) {
  const run = load(file);

  test(file + ': mirror test, automatic side', () => {
    let bad = 0, example = '';
    for (const d of fresh) {
      const a = run(d.y, d.se), b = run(d.y.map((v) => -v), d.se);
      if (a.k0 !== b.k0 || Math.abs(a.estimate + b.estimate) > 1e-9) { bad++; example = example || `k0 ${a.k0} estimate ${a.estimate} vs mirrored k0 ${b.k0} estimate ${b.estimate}`; }
    }
    assert.equal(bad, 0, bad + ' of 40 inputs do not mirror; first: ' + example);
  });

  test(file + ': mirror test, side given (left on the data = right on the mirrored data)', () => {
    let bad = 0, example = '';
    for (const d of fresh) for (const side of ['left', 'right']) {
      const a = run(d.y, d.se, side), b = run(d.y.map((v) => -v), d.se, side === 'left' ? 'right' : 'left');
      if (a.k0 !== b.k0 || Math.abs(a.estimate + b.estimate) > 1e-9) { bad++; example = example || `${side}: k0 ${a.k0} estimate ${a.estimate} vs mirrored k0 ${b.k0} estimate ${b.estimate}`; }
    }
    assert.equal(bad, 0, bad + ' of 80 runs do not mirror; first: ' + example);
  });

  test(file + ': an exactly symmetric funnel has no imputed study', () => {
    const y = Array.from({ length: 20 }, (_, i) => (i - 9.5) / 10), se = y.map((v) => 0.05 + Math.abs(v) / 3);
    for (const estimator of ['L0', 'R0']) assert.equal(run(y, se, 'auto', estimator).k0, 0, estimator);
  });

  for (const estimator of ['L0', 'R0']) test(file + ': the "' + estimator + '" result is metafor\'s ' + estimator + ' (REML)', () => {
    let bad = 0, example = '';
    for (const c of reference) {
      const a = run(c.te, c.se, 'auto', estimator), ref = c[estimator];
      if (a.k0 !== ref.k0 || Math.abs(a.estimate - ref.est) > 1e-4) { bad++; example = example || `${c.id}: page k0 ${a.k0} estimate ${a.estimate.toFixed(4)}; metafor k0 ${ref.k0} (${ref.side}) estimate ${ref.est.toFixed(4)}`; }
    }
    assert.equal(bad, 0, bad + ' of ' + reference.length + ' sets differ; first: ' + example);
  });
}
