// Beats R: RTSA 0.2.2's Mantel-Haenszel risk-ratio variance multiplies counts; with counts stored as integers (as metadat
// ships dat.bcg) R's 32-bit integer arithmetic overflows to NA. RTSA then returns NA fixed-effect z-values silently
// (RTSA defaults) or stops with "missing value where TRUE/FALSE needed" (fixed = TRUE). The page computes in double
// precision and matches RTSA's own answer for the same data stored as doubles.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const T = require(path.join(__dirname, "..", "..", "shared", "refined-tsa.js"));
const O = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "oracle.json"), "utf8"));

test("RTSA fails on integer-stored dat.bcg; the page matches RTSA's double-storage answer", () => {
  assert.equal(O.int_runs.storage, "integer");
  assert.match(O.int_runs.bcg_A4.error, /missing value where TRUE\/FALSE needed/);
  const zInt = O.int_runs.bcg_A1.df.z_fixed.filter((z, i) => O.corpus.bcg.runs.A1.df.z_fixed[i] != null);
  assert.ok(zInt.some((z) => z === null), "RTSA's integer run has NA fixed-effect z-values");

  const rows = O.corpus.bcg.rows.map((r) => ({ study: r.study, eI: r.eI, nI: r.nI, eC: r.eC, nC: r.nC, order: r.order }));
  const cf = O.configs.A4, ref = O.corpus.bcg.runs.A4;
  const res = T.analyse(rows, { outcome: "RR", mc: cf.mc, alpha: cf.alpha, beta: cf.beta, side: cf.side, fixed: true,
    re: cf.re_method, convention: "per-side", profile: "rtsa" });
  assert.equal(res.RIS, ref.RIS);
  const zRef = ref.df.z_fixed.filter((z) => z != null);
  assert.equal(res.looks.length, zRef.length);
  res.looks.forEach((L, j) => assert.ok(Math.abs(L.zFixed - zRef[j]) <= 1e-9 * Math.max(1, Math.abs(zRef[j])), "look " + (j + 1)));
  assert.ok(res.looks.every((L) => Number.isFinite(L.zFixed) && Number.isFinite(L.seFixed)));
});
