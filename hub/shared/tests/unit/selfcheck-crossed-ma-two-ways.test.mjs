// Two independent fits of the same crossed-effects model (shared/crossed-ma.js).
// The page climbs the REML/ML likelihood from several starts; here the same likelihood is written again
// with dense matrices and searched on a grid of variance pairs. If the grid finds a higher value than the
// page's own estimate, the page stopped at a local maximum (the failure behind the earlier
// slope 0.190 against 0.137 case, see crossed-ma-second-maximum.test.mjs).
// Also: shuffle rows, flip effects, swap the order of the terms: same fit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, rng, gauss, perm, pick, collector } from './_selfcheck.mjs';
const C = load('crossed-ma.js');

function inv(A, n) { const M = A.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => +(i === j))]); let ld = 0;
  for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; [M[c], M[p]] = [M[p], M[c]]; const d = M[c][c]; ld += Math.log(Math.abs(d)); for (let j = 0; j < 2 * n; j++) M[c][j] /= d; for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; if (f) for (let j = 0; j < 2 * n; j++) M[r][j] -= f * M[c][j]; } }
  return { inv: M.map((r) => r.slice(n)), ld }; }
function loglik(y, v, X, groups, s2, reml) {
  const n = y.length, p = X[0].length, V = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? v[i] : 0)));
  groups.forEach((g, t) => { for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (g[i] === g[j]) V[i][j] += s2[t]; });
  const { inv: Vi, ld } = inv(V, n), XtVi = Array.from({ length: p }, (_, a) => Array.from({ length: n }, (_, j) => X.reduce((s, row, i) => s + row[a] * Vi[i][j], 0)));
  const A = Array.from({ length: p }, (_, a) => Array.from({ length: p }, (_, b) => X.reduce((s, row, j) => s + XtVi[a][j] * row[b], 0))), { inv: Ai, ld: lda } = inv(A, p);
  const b = Ai.map((r) => r.reduce((s, _, c) => s + r[c] * XtVi[c].reduce((q, w, j) => q + w * y[j], 0), 0));
  const res = y.map((yy, i) => yy - X[i].reduce((s, x, a) => s + x * b[a], 0)), q = res.reduce((s, r, i) => s + r * Vi[i].reduce((t, w, j) => t + w * res[j], 0), 0);
  return -0.5 * (ld + q + (reml ? lda : 0));
}

test('crossed-ma: no higher likelihood on a variance grid than the page reports; shuffle, flip, term order', () => {
  const c = collector(); let fits = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const r = rng(seed * 31), n = 8 + (seed % 10), nG = 2 + (seed % 4), nH = 2 + ((seed >> 1) % 4), a = [], b = [], y = [], v = [], x = [];
    const ua = Array.from({ length: nG }, () => 0.5 * gauss(r)), ub = Array.from({ length: nH }, () => 0.4 * gauss(r));
    for (let i = 0; i < n; i++) { const ga = Math.floor(r() * nG), gb = Math.floor(r() * nH); a.push('a' + ga); b.push('b' + gb); const vv = 0.02 + 0.3 * r(); v.push(vv); const xx = gauss(r); x.push(xx); y.push(0.3 + 0.2 * xx + ua[ga] + ub[gb] + Math.sqrt(vv) * gauss(r)); }
    if (new Set(a).size < 2 || new Set(b).size < 2) continue;
    const reml = seed % 2 === 0, mods = seed % 3 === 0, method = reml ? 'REML' : 'ML', inp = (yy, vv, aa, bb, xx, terms) => ({ yi: yy, vi: vv, columns: { a: aa, b: bb }, terms, mods: mods ? { x: xx } : null, method, profile: false });
    let f; try { f = C.fit(inp(y, v, a, b, x, ['a', 'b'])); } catch (e) { continue; }
    if (!f || !f.sigma2) continue; fits++;
    const X = y.map((_, i) => (mods ? [1, x[i]] : [1])), mine = loglik(y, v, X, [a, b], f.sigma2, reml), grid = [0, 0.001, 0.01, 0.03, 0.1, 0.2, 0.4, 0.8, 1.6, 3];
    let best = -Infinity, bs = null; for (const s1 of grid) for (const s2 of grid) { const l = loglik(y, v, X, [a, b], [s1, s2], reml); if (l > best) { best = l; bs = [s1, s2]; } }
    c.ok(`grid seed=${seed} ${method} mods=${mods}`, best <= mine + 1e-6, `page sigma2=${f.sigma2.map((z) => z.toFixed(4))} ll=${mine.toFixed(6)}; grid sigma2=${bs} ll=${best.toFixed(6)}`);
    const p = perm(n, seed), key = (g) => ({ l: g.logLik, s0: g.sigma2[0], s1: g.sigma2[1], b0: g.beta[0] });
    c.same(`shuffle seed=${seed}`, key(f), key(C.fit(inp(pick(y, p), pick(v, p), pick(a, p), pick(b, p), pick(x, p), ['a', 'b']))), ['l', 's0', 's1', 'b0'], 1e-6, 1e-8);
    const h = C.fit(inp(y.map((z) => -z), v, a, b, x, ['a', 'b']));
    c.same(`sign flip seed=${seed}`, { ...key(f), b0: -f.beta[0] }, key(h), ['l', 's0', 's1', 'b0'], 1e-6, 1e-8);
    const s = C.fit(inp(y, v, a, b, x, ['b', 'a']));
    c.same(`term order seed=${seed}`, { l: f.logLik, s0: f.sigma2[0], s1: f.sigma2[1] }, { l: s.logLik, s0: s.sigma2[1], s1: s.sigma2[0] }, ['l', 's0', 's1'], 1e-6, 1e-8);
  }
  assert.ok(fits >= 80, 'fits run: ' + fits);
  c.done(assert);
});
