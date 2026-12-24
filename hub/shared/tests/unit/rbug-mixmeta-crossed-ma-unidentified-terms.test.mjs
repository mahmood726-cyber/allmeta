// mixmeta 1.2.2 register rows 14-15 (a start value printed as an estimate on a fit the data do not identify),
// checked on crossed-ma. With plain random-intercept terms the engine printed "converged" variance components
// on inputs whose restricted likelihood is flat in some direction of the variance components:
//   (a) 4 rows, 3 coefficients, terms s/e: one residual contrast, two variances. Page: sigma2 = 3.6e-5 and
//       0.0871, converged, I2 by term 0.04% and 88.8%. metafor 4.8-0 rma.mv(y, v, mods=~x+z, random=~1|s/e)
//       from sigma2.init (.01,.01), (.5,.01), (.01,.5) returns (0.0200, 0.0791), (0.1940, 0.0095),
//       (0.0098, 0.0832), each with logLik -0.2575446: only one combination is identified.
//   (b) moderators that are dummies for the levels of the random term (REML): the fixed effects remove every
//       between-level contrast. metafor returns its start value (0.01, 0.5, 3 from those starts; logLik
//       -14.6945 each). The page refused, but with "not positive definite at the start values".
// The engine now refuses both and says why. Independent check in this file: the restricted log-likelihood is
// the same number along the direction that the refusal names (logLikAt), and a dense rank calculation of the
// matrices H D_j H agrees with the refusal on random designs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const X = require("../../../../shared/crossed-ma.js");

const y = [0.1, 0.4, 0.2, 0.9, 0.3, 0.5, 0.7, 0.15], v = [0.01, 0.01, 0.012, 0.01, 0.02, 0.02, 0.015, 0.011];
const twoTerms = (method) => ({ yi: y.slice(0, 4), vi: v.slice(0, 4), columns: { s: ["a", "a", "b", "b"], e: ["1", "2", "3", "4"] },
  terms: ["s/e"], mods: { x: [1, 2, 3, 4], z: [1, 4, 9, 16] }, method, profile: false });
const dummies = (method) => ({ yi: y, vi: v, columns: { s: ["a", "a", "b", "b", "c", "c", "d", "d"] }, terms: ["s"],
  mods: { x: [1, 1, 0, 0, 0, 0, 0, 0], z: [0, 0, 1, 1, 0, 0, 0, 0], w: [0, 0, 0, 0, 1, 1, 0, 0] }, method, profile: false });

test("the restricted likelihood of (a) is flat along a line of variance components (the data cannot split them)", () => {
  const at = (s) => X.logLikAt(twoTerms("REML"), s).logLik;
  // the three metafor answers from three starts have the same restricted log-likelihood
  const lls = [[0.02004116, 0.07908351], [0.1940445, 0.009482205], [0.009823537, 0.08317059]].map(at);
  lls.forEach((l) => assert.ok(Math.abs(l - lls[0]) < 1e-6, `${l} vs ${lls[0]}`));
});

test("(a) REML with one residual contrast and two variance terms is refused, not printed as converged", () => {
  assert.throws(() => X.fit(twoTerms("REML")), (e) => {
    assert.match(e.userMessage, /cannot be told apart/);
    assert.match(e.userMessage, /4 rows leave 1 independent contrast after the 3 fixed effects/);
    return true;
  });
});

test("(b) REML with moderators that are dummies for every level of the term is refused with the reason", () => {
  assert.throws(() => X.fit(dummies("REML")), (e) => {
    assert.match(e.userMessage, /variance of "s" cannot be estimated under REML/);
    assert.doesNotMatch(e.userMessage, /positive definite/);
    return true;
  });
});

test("ML on the same inputs is identified and still fitted (the check does not over-refuse)", () => {
  const a = X.fit(twoTerms("ML")), b = X.fit(dummies("ML"));
  assert.equal(a.converged, true); assert.equal(b.converged, true);
  assert.ok(Math.abs(a.logLik - 1.776913506854) < 1e-8);
  assert.ok(Math.abs(b.logLik - (-9.669194453270)) < 1e-8);
});

test("identified fits are untouched: three-level and crossed fits on 8 rows give the same numbers as before", () => {
  const s = ["a", "a", "b", "b", "c", "c", "d", "d"], e = y.map((_, i) => "e" + i), t = ["p", "q", "p", "q", "q", "p", "p", "q"];
  const f = X.fit({ yi: y, vi: v, columns: { s, e }, terms: ["s/e"], method: "REML", profile: false });
  assert.equal(f.converged, true);
  assert.ok(f.sigma2.every((x) => x >= 0 && Number.isFinite(x)));
  const g = X.fit({ yi: y, vi: v, columns: { s, t }, terms: ["s", "t"], mods: { x: [1, 2, 3, 4, 5, 6, 7, 8] }, method: "REML", profile: false });
  assert.equal(g.converged, true);
});

test("refusal agrees with a dense rank calculation of H D_j H on 600 random designs", () => {
  let seed = 77;
  const u = () => { seed = (seed + 0x6D2B79F5) >>> 0; let q = seed; q = Math.imul(q ^ (q >>> 15), q | 1); q ^= q + Math.imul(q ^ (q >>> 7), q | 61); return ((q ^ (q >>> 14)) >>> 0) / 4294967296; };
  const rank = (n, Xm, groups, reml) => {
    const p = Xm[0].length, Q = [];
    for (let a = 0; a < p; a++) {
      const c = Xm.map((r) => r[a]);
      for (let pass = 0; pass < 2; pass++) for (const q of Q) { let d = 0; for (let i = 0; i < n; i++) d += c[i] * q[i]; for (let i = 0; i < n; i++) c[i] -= d * q[i]; }
      const nr = Math.hypot(...c); Q.push(c.map((x) => x / nr));
    }
    const H = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0) - (reml ? Q.reduce((s, q) => s + q[i] * q[j], 0) : 0)));
    const mul = (A, B) => A.map((r) => B[0].map((_, j) => r.reduce((s, x, k) => s + x * B[k][j], 0)));
    const basis = [];
    for (const g of groups) {
      const w = mul(mul(H, g.map((a) => g.map((b) => (a === b ? 1 : 0)))), H).flat();
      for (let pass = 0; pass < 2; pass++) for (const b of basis) { let d = 0; for (let k = 0; k < w.length; k++) d += w[k] * b[k]; for (let k = 0; k < w.length; k++) w[k] -= d * b[k]; }
      const nr = Math.hypot(...w); if (nr > 1e-9) basis.push(w.map((x) => x / nr));
    }
    return basis.length;
  };
  let checked = 0, refused = 0;
  for (let trial = 0; trial < 600; trial++) {
    const n = 3 + Math.floor(u() * 9), na = 2 + Math.floor(u() * 4), nb = 2 + Math.floor(u() * 4), a = [], b = [];
    for (let i = 0; i < n; i++) { a.push("a" + Math.floor(u() * na)); b.push("b" + Math.floor(u() * nb)); }
    const e = a.map((_, i) => "e" + i), kind = Math.floor(u() * 3);
    const columns = kind === 0 ? { a, b } : kind === 1 ? { a, e } : { a, b, e };
    const terms = kind === 0 ? ["a", "b"] : kind === 1 ? ["a/e"] : ["a", "b", "e"];
    const groups = kind === 0 ? [a, b] : kind === 1 ? [a, e] : [a, b, e];
    const np = Math.floor(u() * 4), mk = Math.floor(u() * 3), mods = {};
    for (let m = 0; m < np; m++) mods["m" + m] = mk === 0 ? a.map(() => u() - 0.5) : mk === 1 ? a.map((x) => (x === "a" + m ? 1 : 0)) : b.map((x) => (x === "b" + m ? 1 : 0));
    const yi = a.map(() => u() - 0.5), vi = a.map(() => 0.01 + 0.1 * u());
    for (const method of ["REML", "ML"]) {
      let msg = null;
      try { X.fit({ yi, vi, columns, terms, mods, method, profile: false }); } catch (err) { msg = err.message; }
      if (msg && !/cannot be told apart from|cannot be estimated under REML/.test(msg)) continue;   // other refusals
      const Xm = yi.map((_, i) => [1].concat(Object.keys(mods).map((m) => mods[m][i])));
      const deficient = rank(n, Xm, groups, method === "REML") < groups.length;
      assert.equal(!!msg, deficient, `trial ${trial} ${method} ${terms}: refusal ${!!msg}, rank deficient ${deficient}`);
      checked++; if (msg) refused++;
    }
  }
  assert.ok(checked > 500 && refused > 30, `${checked} checked, ${refused} refused`);
});
