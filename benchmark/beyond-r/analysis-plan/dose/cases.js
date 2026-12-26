/* The runs behind the committed R reference (reference.json) and its test: each data set with every analysis ticked, some
 * with other options. set: { "analysis:option": value }. Data: the R package dosresmeta 2.2.0 (6 significant digits). */
"use strict";
var fs = require("fs"), path = require("path"), root = path.join(__dirname, "..", "..", "..", "..");
var P = require(path.join(root, "shared/analysis-plan.js")), A = require(path.join(root, "shared/analyse-my-data.js")), E = require(path.join(root, "analyse-my-data/examples.js"));
var CASES = [
  { id: "example", text: E["dose-response"].text },
  { id: "zero-events", text: "study,dose,events,total\nA,0,0,50\nA,5,2,50\nA,10,4,50\nB,0,1,40\nB,10,0,40\nC,0,2,60\nC,5,3,60\nC,20,9,60\nD,0,0,30\nD,5,0,30\n" },
  { id: "reference-in-middle", text: "study,dose,rr,se,cases,n\nA,0,1.3,0.2,10,100\nA,5,1,,20,200\nA,10,0.8,0.1,30,300\nB,0,1.2,0.2,10,100\nB,5,1,,20,250\nB,12,0.9,0.1,30,300\nC,0,1,,50,60\nC,9,1.3,0.1,60,61\n" },
  { id: "alcohol_cvd" }, { id: "alcohol_crc" }, { id: "alcohol_lc" }, { id: "coffee_stroke" }, { id: "coffee_mort" }, { id: "coffee_mort_no_counts" }, { id: "coffee_mort_add" },
  { id: "sim_os" }, { id: "milk_ov" }, { id: "fish_ra" }, { id: "bmi_rc" }, { id: "esoph_counts" }, { id: "ari_means" },
  { id: "alcohol_cvd-knots4", file: "alcohol_cvd", set: { "curve:knots": "4", "main:ci": "hk", "main:estimator": "PM", "main:step": 10 } },
  { id: "coffee_mort-common", file: "coffee_mort", set: { "curve:model": "common", "main:model": "common", "main:cov": "r0.3" } },
  { id: "coffee_mort-knots4", file: "coffee_mort", set: { "curve:knots": "4", "main:cov": "indep", "main:ci": "floor", "main:estimator": "ML" } },
  { id: "alcohol_crc-line", file: "alcohol_crc", set: { "predict:from": "line", "main:ctype": "cc", "main:estimator": "DL", "main:ci": "wald" } },
  { id: "esoph_counts-RR", file: "esoph_counts", set: { "main:measure": "RR", "main:estimator": "SJ" } },
  { id: "esoph_counts-IRR", file: "esoph_counts", set: { "main:measure": "IRR", "curve:knots": "4" } },
  { id: "ari_means-indep", file: "ari_means", set: { "main:cov": "indep", "curve:model": "common" } }
];
function open(c) {
  var t = A.parseTable(c.text || fs.readFileSync(path.join(__dirname, (c.file || c.id) + ".csv"), "utf8")), d = A.detect(t); d.type = "dose-response"; // limits only (bmi_rc) are not yet detected as dose-response data
  return { t: t, d: d, plan: P.propose(P.design(t, d)) };
}
function run(c) {
  var o = open(c), p = o.plan; Object.keys(c.set || {}).forEach(function (k) { var a = k.split(":"); if (!P.setOption(p, a[0], a[1], c.set[k])) throw new Error(c.id + ": option " + k + " could not be set"); });
  p.items.forEach(function (i) { P.setOn(p, i.id, true); }); o.out = P.run(p, o.t, o.d); return o;
}
module.exports = { CASES: CASES, open: open, run: run, P: P, A: A };
