// Trim and fill with every standard error equal and no side given: HTA (two engines), Truthcert1 and the
// Pairwise Pro bundle the hub serves (the same function as Truthcert1's).
// Class P2/P15 (equal SE; side auto-detection) of the publication-bias R package review.
// The automatic side is the sign of a regression slope on the standard error. With equal SEs that regression has no
// slope; what is left is a number of rounding size, and its sign chose the side, the number of imputed studies and
// the "adjusted" estimate. R stops here: metafor 4.8-0 trimfill(rma(yi, sei = sei)) -> "missing value where
// TRUE/FALSE needed" (the slope is NA); meta 8.3-0 trimfill(metagen(yi, sei)) -> "Test for small-study effects not
// feasible as all studies have same precision". Both run when the side is given.
// The same fault in shared/trimfill.js (funnel-plot, limit-ma) is PR #1538; this file covers the engines that PR
// does not touch. They now refuse the automatic side (HTA editorialRevisions reports it undetermined and imputes
// nothing). Accepted behaviour: an error object / thrown error that names the cause, or (the #1538 convention)
// nothing imputed with the side reported as undetermined.
// Reference values for the given-side runs (metafor 4.8-0 in webR, yi and SE as below):
//   trimfill(rma(yi, sei = 0.07, method = "FE"), side = "left")  -> k0 0, estimate -0.04375
//   trimfill(rma(yi, sei = 0.07, method = "FE"), side = "right") -> k0 1, estimate  0.0285714
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const require = createRequire(import.meta.url);

// ---- the engines, loaded from the files the pages load ----
const { MetaAnalysisMethods } = require('../../../../HTA/src/engine/metaMethods.js');
function htaEditorial() {
  const ctx = vm.createContext({ console: { log() {}, warn() {}, error() {} }, Math, performance,
    document: { addEventListener() {}, getElementById() { return null; }, querySelectorAll() { return []; } } });
  ctx.window = ctx; ctx.globalThis = ctx; ctx.EVPPICalculator = function () {}; ctx.NetworkMetaAnalysis = function () {};
  for (const f of ['shared/upper-tail.js', 'shared/ma-core.js', 'HTA/src/engine/editorialRevisions.js']) vm.runInContext(read(f), ctx, { filename: f });
  return new ctx.PublicationBiasTests();
}
// One top-level function of Truthcert1/app.min.js with the functions and constants it needs.
function truthcert1(file = 'Truthcert1/app.min.js') {
  const src = read(file);
  const fn = (name) => {
    const m = new RegExp('(^|\\n)function ' + name + '\\(').exec(src);
    if (!m) return null;
    let i = m.index + m[0].length, depth = 1;
    while (depth) { const ch = src[i++]; if (ch === '(') depth++; else if (ch === ')') depth--; }
    i = src.indexOf('{', i); let d = 0, j = i;
    do { const ch = src[j++]; if (ch === '{') d++; else if (ch === '}') d--; } while (d);
    return src.slice(m.index, j);
  };
  const decl = (name) => {
    const m = new RegExp('\\n(const|let|var) ' + name + '\\s*=\\s*').exec(src);
    if (!m) throw Error(file + ': cannot find ' + name);
    const i = m.index + m[0].length;
    if (src[i] === '{' || src[i] === '[') { let d = 0, j = i; do { const ch = src[j++]; if (ch === '{' || ch === '[') d++; else if (ch === '}' || ch === ']') d--; } while (d); return src.slice(m.index, j) + ';'; }
    return src.slice(m.index, src.indexOf('\n', i));
  };
  const make = () => { const c = vm.createContext({ Math, Number, isFinite, console: { log() {}, warn() {}, error() {} } }); c.window = c; c.globalThis = c;
    for (const f of ['shared/upper-tail.js', 'shared/ma-core.js']) vm.runInContext(read(f), c); return c; };
  const parts = [fn('trimAndFill')];
  for (let tries = 0; tries < 80; tries++) {
    try { vm.runInContext(parts.join('\n') + '\ntrimAndFill([0.1,0.5,0.9,0.3,0.2,0.7],[0.01,0.04,0.09,0.02,0.03,0.05]);', make()); break; }
    catch (e) { const m = /(\w+) is not defined/.exec(e.message); if (!m) throw e; const f = fn(m[1]); if (f) parts.push(f); else parts.unshift(decl(m[1])); }
  }
  const ctx = make(); vm.runInContext(parts.join('\n'), ctx);
  return ctx.trimAndFill;
}

const hm = new MetaAnalysisMethods(), he = htaEditorial(), tc = truthcert1(), pw = truthcert1('Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html');
// Each returns { refused } or { k0, side, estimate, undetermined }.
const engines = {
  'HTA metaMethods.js (fixed effect)': (y, se, side) => { const r = hm.trimAndFill(y.map((e, i) => ({ effect: e, se: se[i] })), side);
    return r.error ? { refused: r.error } : { k0: r.nMissing, side: r.side, estimate: r.adjusted.effect, undetermined: r.sideUndetermined === true }; },
  'HTA editorialRevisions.js (DerSimonian-Laird)': (y, se, side) => { const r = he.trimAndFill(y, se.map((s) => s * s), side);
    return r.error ? { refused: r.error } : { k0: r.nMissing, side: r.side, estimate: r.adjustedEstimate.effect, undetermined: r.sideUndetermined === true }; },
  'Truthcert1 app.min.js (REML)': (y, se, side) => { let r; try { r = tc(y, se.map((s) => s * s), side); } catch (e) { return { refused: e.message }; }
    return { k0: r.k0_imputed, side: r.side, estimate: r.adjusted.effect, undetermined: r.side_undetermined === true || r.sideUndetermined === true }; },  // the Pairwise Pro bundle the hub serves (Pairwiseai/main-screen.html redirects to it): the same function as Truthcert1's
  'Pairwiseai bundle (REML)': (y, se, side) => { let r; try { r = pw(y, se.map((s) => s * s), side); } catch (e) { return { refused: e.message }; }
    return { k0: r.k0_imputed, side: r.side, estimate: r.adjusted.effect, undetermined: false }; },
};

// mulberry32, fixed seed: 400 inputs with one SE for every study.
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const r = rng(77), inputs = [];
for (let i = 0; i < 400; i++) {
  const k = 5 + Math.floor(r() * 10), se = +(0.05 + 0.3 * r()).toFixed(3);
  inputs.push({ y: Array.from({ length: k }, () => +(0.2 + 0.6 * (r() + r() + r() - 1.5)).toFixed(2)), se: Array(k).fill(se) });
}
const Y = [-0.37, -0.55, -0.53, -0.40, 1.12, 0.12, -0.39, 0.65], SE8 = Array(8).fill(0.07);

for (const [name, run] of Object.entries(engines)) {
  test(name + ': equal SEs and no side given -> nothing is imputed from a slope of rounding size', () => {
    let imputed = 0, flips = 0, sides = new Set();
    for (const d of inputs) {
      const a = run(d.y, d.se, 'auto'), b = run(d.y, d.se.map((s) => 2 * s), 'auto');   // same data, every SE doubled exactly
      if (!a.refused && !a.undetermined) { sides.add(a.side); if (a.k0 > 0) imputed++; }
      if (!a.refused && !b.refused && (a.side !== b.side || a.k0 !== b.k0)) flips++;
    }
    assert.equal(flips, 0, flips + ' of 400 inputs change side or k0 when every SE is doubled');
    assert.equal(imputed, 0, imputed + ' of 400 inputs have studies imputed on a side chosen by rounding (sides used: ' + [...sides].join(', ') + ')');
    const one = run(Y, SE8, 'auto');
    assert.ok(one.refused || (one.undetermined && one.k0 === 0), 'the 8-study example is refused or reported as undetermined: ' + JSON.stringify(one));
    if (one.refused) assert.match(one.refused, /standard error|precision|side/i, 'the refusal names the cause');
  });

  test(name + ': a given side still runs with equal SEs', () => {
    const left = run(Y, SE8, 'left'), right = run(Y, SE8, 'right');
    assert.equal(left.refused, undefined); assert.equal(right.refused, undefined);
    assert.equal(left.k0, 0); assert.equal(right.k0, 1);
    assert.ok(Math.abs(left.estimate - -0.04375) < 1e-6, 'left ' + left.estimate);
    assert.ok(Math.abs(right.estimate - 0.0285714) < 1e-6, 'right ' + right.estimate);
  });
}

test('the refusal reaches the pages: HTA shows "Not run", Truthcert1 keeps the reason and still runs the rest of the bias panel', () => {
  const hta = read('HTA/src/ui/advancedSynthesis.js');
  assert.match(hta, /tf\?\.error \? 'Not run'/);
  assert.match(hta, /p\.textContent = tf\?\.error \|\|/);
  const tcSrc = read('Truthcert1/app.min.js');
  assert.match(tcSrc, /t\.trimfill=\(\(\)=>\{try\{return trimAndFill\(n,a,"auto","L0",100,i\)\}catch\(e\)\{return\{error:e\.message\}\}\}\)\(\),t\.selectionModels=/);
  assert.match(tcSrc, /o=\(\(\)=>\{try\{return trimAndFill\(a,s,"auto","L0",100,pwRunMethod\(e\)\)\}catch\(e\)\{return\{error:e\.message\}\}\}\)\(\)/);
  const pwSrc = read('Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html');
  assert.match(pwSrc, /t\.trimfill = \(\(\) => \{ try \{ return trimAndFill\(n, a, "auto", "L0", 100, AppState\.settings\.tau2Method\) \} catch \(e\) \{ return \{ error: e\.message \} \} \}\)\(\), t\.selectionModels = /);
  assert.match(pwSrc, /o = \(\(\) => \{ try \{ return trimAndFill\(a, s, "auto", "L0", 100, AppState\.settings\.tau2Method\) \} catch \(e\) \{ return \{ error: e\.message \} \} \}\)\(\),/);
  assert.match(engines['Pairwiseai bundle (REML)'](Y, SE8, 'auto').refused, /same standard error/);
  const one = engines['Truthcert1 app.min.js (REML)'](Y, SE8, 'auto');
  assert.match(one.refused, /same standard error/);
});

test('unequal SEs are untouched: same k0, side and estimate as before the change', () => {
  const y = [0.1, 0.5, 0.9, 0.3, 0.2, 0.7, 1.1, 0.4], se = [0.1, 0.2, 0.3, 0.14, 0.17, 0.22, 0.35, 0.12];
  // values printed by the unchanged code on main (4a5d07e5)
  const want = { 'HTA metaMethods.js (fixed effect)': [3, 'left', 0.2588821028597043], 'HTA editorialRevisions.js (DerSimonian-Laird)': [2, 'left', 0.3383741751813613], 'Truthcert1 app.min.js (REML)': [2, 'left', 0.3407535477879718], 'Pairwiseai bundle (REML)': [2, 'left', 0.3407535477879718] };
  for (const [name, run] of Object.entries(engines)) {
    const r = run(y, se, 'auto');
    assert.equal(r.refused, undefined); assert.ok(r.side === 'left' || r.side === 'right'); assert.ok(Number.isFinite(r.estimate));
    assert.deepEqual([r.k0, r.side], want[name].slice(0, 2)); assert.ok(Math.abs(r.estimate - want[name][2]) < 1e-9, String(r.estimate));
  }
});
