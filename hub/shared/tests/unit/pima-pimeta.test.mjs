// prediction-interval-ma: shared/pima.js against R pimeta 1.1.4 (CRAN).
// Reference: prediction-interval-ma/validate/pimeta-reference.json, written by pimeta-reference.R in the same folder:
// 40 data sets run through the real R code of pimeta (HTS, HK, SJ, KR, APX at 95% and 90%; PL and BC), 13 bootstrap
// runs from a line-by-line R port of the compiled sampler with R's own random numbers, the Farebrother routine against
// CompQuadForm::farebrother, R's random number stream, and symmetric eigenvalues from eigen().
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../../..");
const P = require(path.join(root, "shared/pima.js"));
const ref = JSON.parse(readFileSync(path.join(root, "prediction-interval-ma/validate/pimeta-reference.json"), "utf8"));

const R = (v) => (v === null || v === undefined || v === "NA" || v === "NaN" ? NaN : v === "Inf" ? Infinity : v === "-Inf" ? -Infinity : v);
const scaled = (a, b) => (a === b ? 0 : Math.abs(a - b) / Math.max(1, Math.abs(b)));
function same(got, want, tol, what) {
  want = R(want);
  if (Number.isNaN(want)) { assert.ok(got == null || Number.isNaN(got), `${what}: R has no value, page has ${got}`); return 0; }
  assert.ok(typeof got === "number" && !Number.isNaN(got), `${what}: R has ${want}, page has no value`);
  const e = scaled(got, want);
  assert.ok(e <= tol, `${what}: page ${got}, R ${want}, scaled difference ${e}`);
  return e;
}
const worst = {};
const note = (k, e) => { worst[k] = Math.max(worst[k] || 0, e); };

test("closed-form prediction and confidence intervals equal R pimeta (HTS, HK, SJ, KR, APX; 40 sets x 2 levels)", () => {
  let n = 0;
  ref.sets.forEach((s, i) => {
    for (const key of Object.keys(s.pima)) {
      const [m, al] = key.split("_"), want = s.pima[key], got = P.pima(s.y, s.se, { method: m, alpha: +al });
      for (const f of ["muhat", "lpi", "upi", "lci", "uci", "tau2h", "vmuhat", "nup", "nuc", "i2h"]) note("closed", same(got[f], want[f], 1e-11, `set ${i} ${key} ${f}`));
      n++;
    }
  });
  assert.equal(n, ref.sets.length * 10);
});

test("KR with few studies: nu - 1 <= 0 gives no prediction interval, as R (qt is NaN)", () => {
  const s = ref.sets[0], got = P.pima(s.y, s.se, { method: "KR" });
  assert.ok(got.nup < 0);
  assert.ok(Number.isNaN(got.lpi) && Number.isNaN(got.upi));
  assert.ok(Number.isFinite(got.muhat));
});

// Saved set 1 is a package failure: an interior fixed point loses to tau^2 = 0.
// Independent base R: optimize the dnorm likelihood over 160 log-spaced variance
// brackets plus zero, then uniroot the PL/BC equations (tolerance 1e-12).
// Preserve the raw pimeta fixture; compare this exception to the corrected oracle.
const boundaryCI = {
  'PL_0.05': [-0.2552096262556382, 0.97580868481686089],
  'BC_0.05': [-0.71055714088868704, 1.4004511396249393],
  'PL_0.1': [-0.082683175747616508, 0.8327833536060375],
  'BC_0.1': [-0.36974518433829029, 1.0796513363209568]
};

// Saved pimeta PL/BC values use an absolute root tolerance of about 1.2e-4
// and early variance stopping. Normalized, converged fits need not match bitwise.
test("PL/BC agree within saved R solver precision except its inferior interior fit", () => {
  ref.sets.forEach((s, i) => {
    for (const key of Object.keys(s.cima)) {
      const [m, al] = key.split("_"), want = s.cima[key];
      if (want.error) { assert.throws(() => P.cima(s.y, s.se, { method: m, alpha: +al }), `set ${i} ${key}`); continue; }
      const got = P.cima(s.y, s.se, { method: m, alpha: +al });
      if (i === 1) {
        const mu = s.y.reduce((sum, y, j) => sum + y / s.se[j] ** 2, 0) / s.se.reduce((sum, se) => sum + 1 / se ** 2, 0);
        const ll = (mu, tau2) => s.y.reduce((sum, y, j) => {
          const v = s.se[j] ** 2 + tau2;
          return sum - (Math.log(v) + (y - mu) ** 2 / v) / 2;
        }, 0);
        assert.ok(ll(mu, 0) > ll(want.muhat, want.tau2h), 'boundary beats saved pimeta fit');
        assert.equal(got.tau2h, 0);
        same(got.muhat, mu, 1e-12, `${key} boundary mean`);
        const tight = P.cima(s.y, s.se, { method: m, alpha: +al, tight: true });
        for (const [j, f] of ['lci', 'uci'].entries()) {
          same(got[f], boundaryCI[key][j], 1e-4, `${key} default boundary ${f}`);
          same(tight[f], boundaryCI[key][j], 1e-6, `${key} tight boundary ${f}`);
        }
        continue;
      }
      for (const f of ["muhat", "lci", "uci", "tau2h"]) note("likelihood", same(got[f], want[f], 1e-4, `set ${i} ${key} ${f}`));
    }
  });
});

test("the bootstrap draws the same tau^2 and gives the same limits as R for the same seed", () => {
  assert.ok(ref.boot.length >= 13);
  ref.boot.forEach((b, i) => {
    const s = ref.sets[b.set], got = P.pima(s.y, s.se, { method: "boot", B: b.B, seed: b.seed, alpha: b.alpha, sampling: b.sampling, nodes: 400 });
    for (const f of ["lpi", "upi", "lci", "uci"]) note("boot", same(got[f], b[f], 1e-10, `boot ${i} ${f}`));
    b.rnd.forEach((v, j) => note("bootrnd", same(got.rnd[j], v, 1e-9, `boot ${i} tau2 draw ${j}`)));
  });
});

test("the three built-in examples equal R at B = 25000, seed 3141592", () => {
  for (const nm of Object.keys(ref.examples)) {
    const e = ref.examples[nm];
    for (const m of Object.keys(e.pima)) { const got = P.pima(e.y, e.se, { method: m }); for (const f of Object.keys(e.pima[m])) note("examples", same(got[f], e.pima[m][f], 1e-11, `${nm} ${m} ${f}`)); }
    for (const m of Object.keys(e.cima)) { const got = P.cima(e.y, e.se, { method: m }); for (const f of Object.keys(e.cima[m])) note("examples", same(got[f], e.cima[m][f], 1e-4, `${nm} ${m} ${f}`)); }
    const got = P.pima(e.y, e.se, { method: "boot", B: e.boot.B, seed: e.boot.seed });
    for (const f of ["lpi", "upi", "lci", "uci", "tau2h"]) note("examples", same(got[f], e.boot[f], 1e-10, `${nm} boot ${f}`));
  }
});

test("Farebrother routine equals the port of R's C++ and CompQuadForm::farebrother", () => {
  ref.pq.forEach((p, i) => {
    note("pq", same(P.pQ(p.q, p.lambda, 100000, 1e-10).prob, p.port, 1e-12, `pq ${i} port`));
    note("pq", same(p.port, p.farebrother, 1e-9, `pq ${i} CompQuadForm`));
  });
});

test("random numbers equal R: set.seed, runif, rnorm (inversion), rt through rgamma (both algorithms)", () => {
  ref.rng.forEach((r, i) => {
    const g = new P.Rng(r.seed);
    r.unif.forEach((v, j) => note("rng", same(g.unif(), v, 1e-14, `rng ${i} unif ${j}`)));
    r.norm.forEach((v, j) => note("rng", same(g.norm(), v, 1e-12, `rng ${i} norm ${j}`)));
    r.t.forEach((v, j) => note("rng", same(g.t(r.df), v, 1e-12, `rng ${i} t(${r.df}) ${j}`)));
  });
});

test("symmetric eigenvalues equal R eigen()", () => {
  ref.eig.forEach((e, i) => {
    const n = e.n, A = [];
    for (let r = 0; r < n; r++) { A.push([]); for (let c = 0; c < n; c++) A[r].push(e.m[c * n + r]); }
    P.eigvals(A, n).forEach((x, j) => note("eig", same(x, e.values[j], 1e-12, `eig ${i}[${j}]`)));
  });
});

test("the REML iteration of pimeta stops early; the tight option reaches metafor's REML (and says how far R is off)", () => {
  let nTight = 0, maxTight = 0, maxPimeta = 0;
  ref.sets.forEach((s, i) => {
    if (s.metafor_reml_tau2 == null) return;
    const t = P.tau2REML(s.y, s.se, 100000, 1e-13), t0 = P.tau2REML(s.y, s.se);
    maxTight = Math.max(maxTight, scaled(t, s.metafor_reml_tau2)); maxPimeta = Math.max(maxPimeta, Math.abs(t0 - s.metafor_reml_tau2) / (1 + s.metafor_reml_tau2)); nTight++;
  });
  assert.ok(nTight >= 40);
  assert.ok(maxTight < 1e-9, `tight REML vs metafor ${maxTight}`);
  assert.ok(maxPimeta < 1e-4, `pimeta REML vs metafor ${maxPimeta}`);
  note("pimetaREMLvsMetafor", maxPimeta);
});

test("input is checked: too few studies, non-positive SE, bad alpha, unknown method", () => {
  assert.throws(() => P.pima([0.1, 0.2], [0.1, 0.1], { method: "HK" }), /At least 3 studies/);
  assert.doesNotThrow(() => P.pima([0.1, 0.2], [0.1, 0.1], { method: "boot", B: 200, seed: 1 }));
  assert.throws(() => P.pima([0.1, 0.2, 0.3], [0.1, 0, 0.1], { method: "HTS" }), /standard error must be above 0/);
  assert.throws(() => P.pima([0.1, 0.2, 0.3], [0.1, 0.1], { method: "HTS" }), /same length/);
  assert.throws(() => P.pima([0.1, 0.2, 0.3], [0.1, 0.1, 0.1], { method: "HTS", alpha: 1.5 }), /alpha/);
  assert.throws(() => P.pima([0.1, 0.2, 0.3], [0.1, 0.1, 0.1], { method: "nope" }), /Unknown method/);
});

test("identical estimates: all tau^2 draws are 0 and the intervals have zero width (R warns, then returns this)", () => {
  const r = P.pima([0.3, 0.3, 0.3, 0.3], [0.1, 0.2, 0.1, 0.3], { method: "boot", B: 300, seed: 1 });
  assert.ok(r.notes.identical);
  assert.ok(Math.abs(r.upi - r.lpi) < 1e-12);
});

test("summary of worst differences", () => { console.log("worst scaled differences vs R:", JSON.stringify(worst)); });
