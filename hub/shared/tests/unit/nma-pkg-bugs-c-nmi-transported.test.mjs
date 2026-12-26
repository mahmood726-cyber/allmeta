// Pins for nmi (shared/nmi.js, independent covariance, the page's two-subgroup single-modifier path) and
// transported-nma (shared/transported-nma-v1.js): bug classes from the 23 Dec 2026 audit registers of the R network
// meta-analysis packages (multinma register rows in brackets; gemtc/BUGSnet ids as G/B) that these pages do not
// show on these inputs. The R claims themselves are not re-tested here. Engines are run as the pages load them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
function load(files) {
  const ctx = { console }; ctx.window = ctx; ctx.globalThis = ctx; vm.createContext(ctx);
  for (const f of files) vm.runInContext(readFileSync(new URL(f, root), 'utf8'), ctx, { filename: f });
  return ctx;
}
const NMI = load(['shared/ma-core.js', 'shared/nma-multiarm-v1.js', 'shared/nmi.js']).AlmNMI;
const TN = load(['shared/ma-core.js', 'shared/multiplicative-nma.js', 'shared/transported-nma-v1.js']).AlmTransportedNMA;
const near = (a, b, what, tol = 1e-10) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(a)), `${what}: ${a} vs ${b}`);

// ---------- nmi ----------
const D = [['T1', 'A', 'B', 0, 0.30, 0.44, 1, 1.30, 0.22], ['T2', 'A', 'B', 0, 0.42, 0.46, 1, 1.24, 0.24], ['T3', 'A', 'C', 0, 0.55, 0.22, 1, 2.05, 0.44],
  ['T4', 'A', 'C', 0, 0.48, 0.24, 1, 2.12, 0.46], ['T5', 'B', 'C', 0, 0.2, 0.3, 1, 0.9, 0.3]];
const st = (rs, f = x => x) => rs.map(r => f({ study: r[0], t1: r[1], t2: r[2], X: [[r[3]], [r[6]]], TE: [r[4], r[7]], se: [r[5], r[8]] }));
const nmi = (S, x, o = {}) => NMI.fit(S, [x], { ref: 'A', model: 'fe', cov: 'independent', points: 'subgroups', ...o });
// effect of b versus a and its SE, from any fit
function contrast(f, a, b) {
  const c = f.contrasts.find(q => q.from === a && q.to === b); if (c) return [c.est, c.se];
  const r = f.contrasts.find(q => q.from === b && q.to === a); return [-r.est, r.se];
}
const PAIRS = [['A', 'B'], ['A', 'C'], ['B', 'C']];
function sameNmi(f, g, what, map = t => t, k = 1) {
  assert.equal(g.ok, true, `${what}: ${g.error}`);
  for (const [a, b] of PAIRS) { const x = contrast(f, a, b), y = contrast(g, map(a), map(b)); near(x[0], y[0] / k, `${what} ${a}>${b}`); near(x[1], y[1] / k, `${what} ${a}>${b} SE`); }
}
for (const model of ['fe', 're']) {
  const base = nmi(st(D), 0.5, { model });
  test(`nmi ${model}: row order, subgroup order and the direction a study is entered in do not matter [multinma 1; B01]`, () => {
    sameNmi(base, nmi(st(D.slice().reverse()), 0.5, { model }), 'reversed');
    sameNmi(base, nmi(st([D[2], D[4], D[0], D[3], D[1]]), 0.5, { model }), 'shuffled');
    sameNmi(base, nmi(st(D, s => ({ ...s, X: [s.X[1], s.X[0]], TE: [s.TE[1], s.TE[0]], se: [s.se[1], s.se[0]] })), 0.5, { model }), 'subgroups swapped');
    sameNmi(base, nmi(st(D, s => ({ ...s, t1: s.t2, t2: s.t1, TE: s.TE.map(v => -v) })), 0.5, { model }), 't1/t2 swapped');
  });
  test(`nmi ${model}: modifier and effect in other units, and from another origin [G02; multinma 6, 77]`, () => {
    sameNmi(base, nmi(st(D, s => ({ ...s, X: s.X.map(r => [r[0] * 100]) })), 50, { model }), 'modifier x100');
    sameNmi(base, nmi(st(D, s => ({ ...s, X: s.X.map(r => [r[0] + 5000]) })), 5000.5, { model }), 'modifier +5000');
    sameNmi(base, nmi(st(D, s => ({ ...s, TE: s.TE.map(v => v * 1000), se: s.se.map(v => v * 1000) })), 0.5, { model }), 'effect x1000', t => t, 1000);
  });
  test(`nmi ${model}: names with ":" and brackets, prefix names, and any reference [multinma 4, 5, 13, 43-47; B03]`, () => {
    for (const nm of [{ A: 'Drug A', B: 'Drug AB', C: 'Drug A:[1]' }, { A: 'I', B: 'II', C: 'III' }, { A: 'TNF', B: 'TNFplus', C: 'TNF_plus' }, { A: '1', B: '10', C: '2' }])
      sameNmi(base, nmi(st(D, s => ({ ...s, t1: nm[s.t1], t2: nm[s.t2] })), 0.5, { model, ref: nm.A }), JSON.stringify(nm), t => nm[t]);
    for (const ref of ['B', 'C']) sameNmi(base, nmi(st(D), 0.5, { model, ref }), `reference ${ref}`);
  });
}
test('nmi: study labels "S:1", "S_1" and "S[1]" are three studies; one label twice is refused [multinma 13, 14, 92]', () => {
  const rows = l => st(l.map(s => [s, 'A', 'B', 0, 0.3, 0.1, 1, 0.5, 0.1]));
  const f = nmi(rows(['S:1', 'S_1', 'S[1]']), 0.5);
  assert.equal(f.interpolated.length, 3);
  near(contrast(f, 'A', 'B')[1], 0.1 * Math.sqrt(0.5) / Math.sqrt(3), 'SE of three independent studies', 1e-12);
  assert.match(nmi(rows(['S', 'S']), 0.5).error, /duplicated comparison/);
});
test('nmi: a disconnected network is refused; a study with one modifier level is pooled with a warning [multinma 71, 102]', () => {
  const two = (a, b, id) => [id, a, b, 0, 0.3, 0.1, 1, 0.5, 0.1];
  assert.equal(nmi(st([two('A', 'B', '1'), two('A', 'B', '2'), two('C', 'D', '3'), two('C', 'D', '4')]), 0.5).ok, false);
  const f = nmi(st([['a', 'A', 'B', 1, 0.3, 0.1, 1, 0.5, 0.1], ['b', 'A', 'B', 0, 0.3, 0.1, 1, 0.5, 0.1]]), 0.5);
  assert.ok(f.warnings.some(w => /^Study a: .*assumes no effect modification/.test(w)));
});

// ---------- transported-nma ----------
const C = [['S1', 'A', 'B', 0.20, 0.10], ['S2', 'A', 'C', 0.55, 0.12], ['S3', 'B', 'C', 0.30, 0.11], ['S4', 'A', 'C', 0.62, 0.13], ['S5', 'B', 'C', 0.18, 0.12], ['S6', 'A', 'B', 0.34, 0.10], ['S7', 'A', 'B', 0.25, 0.2]];
const AGE = [52, 55, 58, 71, 74, 76, 60], FEM = [0, 1, 0, 1, 1, 0, 1];
function tn(o = {}) {
  const idx = o.order || C.map((_, i) => i), nm = o.nm || (x => x), cs = o.cs || 1, sh = o.sh || 0;
  const rows = idx.map((i, k) => { const r = C[i], sw = o.swap && o.swap.includes(i); return { trtA: nm(sw ? r[2] : r[1]), trtB: nm(sw ? r[1] : r[2]), yi: sw ? -r[3] : r[3], sei: r[4], study: k, _label: r[0] }; });
  const studies = idx.map(i => ({ label: C[i][0], cov: o.cov ? o.cov(i) : { age: AGE[i] * cs + sh } }));
  return TN.run({ rows, studies, treatments: (o.T || ['A', 'B', 'C']).map(nm), target: o.target || { age: 65 * cs + sh }, higherIsBetter: o.hib !== false });
}
// B vs A and C vs A with SEs, P-scores, ESS: from a fit with any reference
function sumT(r, nm = x => x) {
  assert.equal(r.ok, true, r.error);
  const e = r.transported.effects, ref = Object.keys(e).find(t => e[t].se === 0 && e[t].estimate === 0);
  const d = t => e[nm(t)].estimate - e[nm('A')].estimate;
  return { B: d('B'), C: d('C'), ess: r.transport.ess, tau2: r.transported.tau2, pA: r.transported.pScore[nm('A')], pB: r.transported.pScore[nm('B')], pC: r.transported.pScore[nm('C')], ref };
}
function sameT(a, b, what) { for (const k of ['B', 'C', 'ess', 'tau2', 'pA', 'pB', 'pC']) near(a[k], b[k], `${what} ${k}`, 1e-8); }
const tbase = sumT(tn());
test('transported-nma: row order and the direction a contrast is entered in do not matter [multinma 1; B01]', () => {
  sameT(tbase, sumT(tn({ order: [6, 5, 4, 3, 2, 1, 0] })), 'reversed');
  sameT(tbase, sumT(tn({ order: [3, 0, 6, 2, 5, 1, 4] })), 'shuffled');
  sameT(tbase, sumT(tn({ swap: [0, 2, 3, 6] })), 'contrasts swapped');
});
test('transported-nma: covariate in other units or from another origin [unit rescaling; multinma 6, 77]', () => {
  sameT(tbase, sumT(tn({ cs: 1000 })), 'x1000'); sameT(tbase, sumT(tn({ sh: 5000 })), '+5000');
});
test('transported-nma: names with ":" and brackets, prefix names, and any reference [multinma 4, 5, 13, 43-47; B03]', () => {
  for (const nm of [{ A: 'Drug A', B: 'Drug AB', C: 'Drug A:[1]' }, { A: 'I', B: 'II', C: 'III' }, { A: 'TNF', B: 'TNFplus', C: 'TNF_plus' }])
    sameT(tbase, sumT(tn({ nm: x => nm[x] }), x => nm[x]), JSON.stringify(nm));
  sameT(tbase, sumT(tn({ T: ['B', 'A', 'C'] })), 'reference B'); sameT(tbase, sumT(tn({ T: ['C', 'A', 'B'] })), 'reference C');
});
test('transported-nma: P-scores for "lower is better" are one minus those for "higher is better" [G03]', () => {
  const hi = tn(), lo = tn({ hib: false });
  for (const t of ['A', 'B', 'C']) near(hi.transported.pScore[t] + lo.transported.pScore[t], 1, `P-score ${t}`, 1e-12);
});
test('transported-nma: a 0/1 covariate is balanced in any row order; a covariate not being balanced does not change the fit [multinma 1, 66-68]', () => {
  const a = sumT(tn({ cov: i => ({ fem: FEM[i] }), target: { fem: 0.5 } })), b = sumT(tn({ order: [6, 5, 4, 3, 2, 1, 0], cov: i => ({ fem: FEM[i] }), target: { fem: 0.5 } }));
  sameT(a, b, '0/1 covariate reversed');
  sameT(tbase, sumT(tn({ cov: i => ({ age: AGE[i], fem: FEM[i] }), target: { age: 65 } })), 'extra covariate not in the target');
});
test('transported-nma: refusals, not silent fits: non-numeric covariate, missing covariate, unknown target name, target outside the studies, multi-arm study [multinma 25, 53, 56, 89]', () => {
  assert.match(tn({ cov: i => ({ fem: !!FEM[i] }), target: { fem: 0.5 } }).error, /missing covariate 'fem'/);   // true/false is not a number
  assert.match(tn({ cov: i => ({ fem: FEM[i] ? 'yes' : 'no' }), target: { fem: 0.5 } }).error, /missing covariate 'fem'/);
  assert.match(tn({ cov: i => (i === 2 ? {} : { age: AGE[i] }) }).error, /study 3 missing covariate 'age'/);
  assert.match(tn({ target: { Age: 65 } }).error, /missing covariate 'Age'/);
  assert.match(tn({ target: { age: 80 } }).error, /target outside an observed covariate range/);
  const multi = TN.run({ rows: [{ trtA: 'A', trtB: 'B', yi: 0.2, sei: 0.1, study: 0 }, { trtA: 'A', trtB: 'C', yi: 0.5, sei: 0.1, study: 0 }, { trtA: 'B', trtB: 'C', yi: 0.3, sei: 0.1, study: 1 }],
    studies: [{ cov: { age: 50 } }, { cov: { age: 60 } }], treatments: ['A', 'B', 'C'], target: { age: 55 } });
  assert.equal(multi.ok, false);
});
