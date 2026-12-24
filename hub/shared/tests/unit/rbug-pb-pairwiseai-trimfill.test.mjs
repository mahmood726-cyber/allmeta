// Pairwiseai trim and fill: which copies are the standard estimator, and an honest label on those that are not.
// Classes P6 (direction: mirror test) and P15 (trim and fill) of the publication-bias R package review.
// - The copy the hub serves (Pairwiseai/main-screen.html redirects to TruthCert-PairwisePro-v1.0-bundle.html) is a port
//   of metafor::trimfill. It mirrors exactly and matches metafor's L0 and R0 (REML) on the reference sets.
// - Pairwiseai/app.js (loaded by TruthCert-PairwisePro-v1.0-fast.html) and the inline script of
//   "Pairwiseai/pairwise-pro-v2_2_evalue (5).html" hold the app's older own algorithm. It is not the Duval-Tweedie L0
//   or R0 estimator: it fails the mirror test and differs from metafor. Decision taken: the engine is not changed;
//   the card, the narrative sentence and the exported R script say it is a heuristic. Numbers are pinned unchanged.
// Reference: metafor 4.8-0 in webR, trimfill(rma(te, sei = se, method = "REML"), estimator = "L0" | "R0")
// (rbug-pb-pairwiseai-trimfill.R -> rbug-pb-pairwiseai-trimfill.json).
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

const mirrorFailures = (run) => { let bad = 0;
  for (const d of fresh) for (const side of ['auto', 'left', 'right']) {
    const a = run(d.y, d.se, side), b = run(d.y.map((v) => -v), d.se, side === 'left' ? 'right' : side === 'right' ? 'left' : 'auto');
    if (a.k0 !== b.k0 || Math.abs(a.estimate + b.estimate) > 1e-9) bad++;
  } return bad; };
const differFromMetafor = (run, estimator) => reference.filter((c) => { const a = run(c.te, c.se, 'auto', estimator), ref = c[estimator];
  return a.k0 !== ref.k0 || Math.abs(a.estimate - ref.est) > 1e-4; }).length;

test('the copy the hub serves is the standard estimator: mirrors exactly and matches metafor L0 and R0', () => {
  assert.match(read('Pairwiseai/main-screen.html'), /url=\.\/TruthCert-PairwisePro-v1\.0-bundle\.html/);
  const run = load('Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html');
  assert.equal(mirrorFailures(run), 0);
  assert.equal(differFromMetafor(run, 'L0'), 0);
  assert.equal(differFromMetafor(run, 'R0'), 0);
});

// k0, side and estimate of the older algorithm on the first six fresh sets (default arguments), as on main 4a5d07e5.
const PINNED = {
  'Pairwiseai/app.js': [[0,"left",0.3993145303],[2,"left",0.1997721026],[1,"left",0.7017591944],[4,"right",0.1722793501],[2,"left",0.5053123102],[0,"right",0.2071815218]],
  'Pairwiseai/pairwise-pro-v2_2_evalue (5).html': [[0,"left",0.3998522781],[2,"left",0.2018440472],[0,"left",0.6552368246],[4,"right",0.1720513887],[2,"left",0.500217053],[0,"right",0.2071815213]],
};

for (const file of ['Pairwiseai/app.js', 'Pairwiseai/pairwise-pro-v2_2_evalue (5).html']) {
  const run = load(file), src = read(file);

  test(file + ': the older algorithm is still not the standard estimator (the label is true)', () => {
    assert.ok(mirrorFailures(run) > 0, 'fails the mirror test');
    assert.ok(differFromMetafor(run, 'L0') > 0 && differFromMetafor(run, 'R0') > 0, 'differs from metafor L0 and R0');
  });

  test(file + ': the card, the narrative and the exported R script say it is a heuristic', () => {
    assert.match(src, /<h2 class="card__title">✂️ Trim and Fill \(heuristic\)<\/h2>/);
    assert.doesNotMatch(src, /Trim and Fill \(Duval & Tweedie\)<\/h2>/);
    assert.match(src, /id="trimfillHeuristicNote" role="note"[^>]*>This card uses this app's own heuristic\. It is not the Duval-Tweedie L0 or R0 estimator, and the number of imputed studies, the side and the adjusted effect may differ from metafor and meta\. For the standard method use the allmeta pubbias-tests or funnel-plot page\.<\/p>/);
    assert.match(src, /<p>Trim-and-fill \(this app\\?'s heuristic, not the Duval-Tweedie L0 or R0 estimator\) imputed /);
    assert.match(src, /# --- 5\.5 Trim and Fill ---(\\n|\n)# NOTE: trimfill\(\) below is the standard Duval-Tweedie estimator \(metafor\)\. The app's own trim-and-fill card is a(\\n|\n)# heuristic, not that estimator, so this R result may differ from the card\./);
  });

  test(file + ': numbers unchanged', () => {
    const got = fresh.slice(0, 6).map((d) => { const r = run(d.y, d.se); return [r.k0, r.side, +r.estimate.toFixed(10)]; });
    assert.deepEqual(got, PINNED[file]);
  });
}
