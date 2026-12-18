// Beats R (reports what RTSA does not): a prediction interval with t(k-1) at every cumulative look, checked against
// metafor. RTSA 0.2.2's RTSA() output has no prediction interval (its results and results_df names are in the
// fixture). Also guards the tell-tale of the z-based interval: a PI equal to the CI when tau^2 = 0.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const T = require(path.join(__dirname, "..", "..", "shared", "refined-tsa.js"));
const O = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "oracle.json"), "utf8"));
const PS = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "oracle-pi.json"), "utf8"));

test("RTSA reports no prediction interval", () => {
  const run = O.corpus.lee2004.runs.A1;
  const names = [].concat(run.names_results, run.names_rd).map(String);
  assert.ok(names.length > 10);
  assert.ok(!names.some((n) => /pred|pi\.|^pi|PI/.test(n)), names.join(","));
});

test("page PI (t with k-1 df) equals metafor at every cumulative look of every corpus dataset", () => {
  let n = 0;
  for (const name of Object.keys(O.corpus)) {
    const ds = O.corpus[name];
    const rows = ds.rows.map((r) => ({ eI: r.eI, nI: r.nI, eC: r.eC, nC: r.nC, order: r.order, study: r.study }))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.study - b.study);
    const prep = T.metaPrepare(rows, { outcome: "RR" });
    for (const p of ds.pi) {
      const sub = T.metaPrepare(prep.data.slice(0, p.k).map((d) => ({ eI: d.eI, nI: d.nI, eC: d.eC, nC: d.nC })), { outcome: "RR" });
      if (p.dl_knha && !p.dl_knha.error) {
        const s = T.synthesize(sub, { re: "DL_HKSJ", profile: "rtsa" });
        assert.ok(Math.abs(s.pi.lo - p.dl_knha.pi_lb) <= 1e-8 && Math.abs(s.pi.hi - p.dl_knha.pi_ub) <= 1e-8, name + " k=" + p.k);
        n++;
      }
      // REML reference: metafor refitted with threshold 1e-13 (amendment A4; the default 1e-5 stop is too loose for 1e-8)
      const st = PS.corpus[name] && PS.corpus[name].find((x) => x.k === p.k);
      if (p.reml && !p.reml.error && st && !st.error) {
        const s = T.synthesize(sub, { re: "REML", profile: "allmeta" });
        assert.ok(Math.abs(s.pi.lo - st.pi_lb) <= 1e-8 && Math.abs(s.pi.hi - st.pi_ub) <= 1e-8, name + " k=" + p.k + " REML");
        // metafor's default (test = "z") predict() would use qnorm: the page must NOT equal it when k is small
        if (p.k <= 5) assert.ok(Math.abs(s.pi.lo - p.reml.pi_z_lb) > 1e-6, "page PI is not the z-based PI");
        n++;
      }
    }
  }
  assert.ok(n > 300, "PI checks: " + n);
});

test("with tau^2 = 0 the PI is still wider than the CI (t with k-1 df)", () => {
  const rows = [[10, 100, 15, 100], [12, 110, 16, 105], [9, 95, 14, 100]].map((r) => ({ eI: r[0], nI: r[1], eC: r[2], nC: r[3] }));
  const s = T.synthesize(T.metaPrepare(rows, { outcome: "RR" }), { re: "REML", profile: "allmeta" });
  assert.equal(s.tau2, 0);
  assert.ok(Math.abs(s.pi.tcrit - 4.302652729749464) < 1e-9, "t quantile with 2 df");
  assert.ok(s.pi.hi - s.pi.lo > 2 * 1.96 * s.pi.se * 1.5, "t(2) = 4.30 makes the PI much wider than the z CI");
});
