// Illustration only: BCG (shared/canonical-datasets.js) with design mapped to risk (rct -> low, obs -> high).
// This is NOT a risk-of-bias assessment of those trials; it exercises the pipeline on a real, canonical effect set.
"use strict";
const RW = require("../../shared/rob-weighted.js"), CD = require("../../shared/canonical-datasets.js");
const ds = CD.get("bcg");
const S = ds.effect_se.map(s => ({ label: s.label, ratings: [s.design === "obs" ? "high" : "low"], yi: s.yi, vi: s.vi }));
for (const method of ["DL", "REML"]) {
  const ws = RW.weightedSummary(S, ["Overall"], { method }), st = RW.stratify(S, ["Overall"], { method }), g = RW.gradeSuggestion(ws, st);
  const f = x => x && { k: x.k, mu: +x.mu.toFixed(4), ci: [+x.ciLo.toFixed(4), +x.ciHi.toFixed(4)], tau2: +x.tau2.toFixed(4) };
  console.log(method, JSON.stringify({ highShare: +ws.overall.share.high.toFixed(4), all: f(st.all), exclHigh: f(st.exclHigh), diff: st.diffExclHigh, qBetween: st.qBetween, suggestion: g.label, reasons: g.reasons }, null, 1));
}
