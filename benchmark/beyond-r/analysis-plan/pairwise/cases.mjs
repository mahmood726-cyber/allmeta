// The data sets and settings checked against R (metafor 4.8-0) for two-group, single-group and correlation data. Used by
// hub/shared/tests/unit/analysis-plan-pairwise.test.mjs and by make-reference.mjs.
// The .csv files are published meta-analyses from the R package metadat, with the columns renamed. EDGE data are made up.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const root = new URL("../../../../", import.meta.url);
export const P = require(new URL("shared/analysis-plan.js", root).pathname);
export const A = require(new URL("shared/analyse-my-data.js", root).pathname);
export const EX = require(new URL("analyse-my-data/examples.js", root).pathname);

const B = "study,events_treatment,n_treatment,events_control,n_control\n", E = "study,effect,se\n";
export const EDGE = {
  "two-studies": E + "S1,0.2,0.1\nS2,0.5,0.15\n",
  "three-alike": E + "S1,0.21,0.1\nS2,0.2,0.15\nS3,0.19,0.12\n",
  "empty-cells": B + "S1,0,50,3,51\nS2,2,61,5,60\nS3,0,40,0,41\nS4,1,30,4,31\nS5,20,20,19,21\nS6,3,44,6,43\n",
  "names-with-punctuation": "study,effect,se,region of trial,year\n\"M\u00fcller, \"\"A\"\"\",0.2,0.1,\"North, east\",2001\nO'Neil \\ B,0.5,0.15,South,2003\nS3,-0.1,0.2,\"North, east\",2002\nS4,0.3,0.12,South,1999\nS5,0.32,0.22,\"North, east\",2010\n",
  "hazard-ratios-with-groups": "study,HR,lower,upper,phase,year\nA,0.8,0.6,1.07,II,2001\nB,0.7,0.5,0.98,III,2004\nC,0.95,0.8,1.13,III,2008\nD,0.6,0.35,1.03,II,2009\nE,0.88,0.7,1.11,III,2012\n",
};
export const EXAMPLES = ["binary-bcg", "continuous", "effect-se", "effect-ci-hr", "correlation", "proportion", "messy"];
export const REAL = ["bcg", "li2007", "nielweise2007", "yusuf1985", "linde2005", "egger2001", "hine1989", "lee2004", "normand1999", "curtis1998", "raudenbush1985", "bangertdrowns2004", "molloy2014", "mcdaniel1994", "pritz1997"];
export const text = (name) => EDGE[name] || (EXAMPLES.includes(name) ? EX[name].text : readFileSync(new URL(name + ".csv", import.meta.url), "utf8"));

const c = (data, main, other, primary) => ({ id: data + Object.values(main || {}).concat(Object.entries(other || {}).map(([k, v]) => k + "=" + Object.values(v)), primary ? ["main=" + primary] : []).map((v) => "~" + v).join(""), data, main: main || {}, other: other || {}, primary });
export const CASES = [...EXAMPLES.map((d) => c(d)), ...REAL.map((d) => c(d)), ...Object.keys(EDGE).map((d) => c(d)),
  c("bcg", { measure: "RR", estimator: "DL", ci: "wald" }, { "sub:allocation": { tau: "common" }, "reg:latitude": { test: "z" }, asym: { test: "egger" }, cumulative: { order: "precision" } }),
  c("bcg", { measure: "RD", estimator: "PM", ci: "hk" }), c("effect-se", { ci: "floor" }), c("bcg", { model: "common" }), c("bcg", { estimator: "ML" }, { rare: { method: "peto" }, bayes: { scale: "0.1" } }), c("bcg", {}, {}, "rare"), c("bcg", {}, {}, "bayes"),
  c("yusuf1985", {}, { rare: { method: "peto" } }, "rare"), c("nielweise2007", { measure: "RR" }, {}, "rare"), c("empty-cells", { measure: "RD" }, {}, "rare"),
  c("curtis1998", { measure: "MD", estimator: "ML" }), c("normand1999", { measure: "MD", ci: "wald" }), c("raudenbush1985", { estimator: "PM" }, { "sub:setting": { tau: "common" } }), c("molloy2014", { model: "common" }, { selection: { favour: "greater" } }), c("li2007", {}, { selection: { favour: "greater" } }),
  c("bcg", { estimator: "SJ" }), c("bcg", { estimator: "PM", ci: "wald" }, { "sub:allocation": { tau: "common" } }), c("bcg", { estimator: "ML", ci: "hk" }, { "sub:allocation": { tau: "common" } }), c("bcg", { estimator: "SJ", ci: "floor" }, { "sub:allocation": { tau: "common" } }), c("raudenbush1985", { estimator: "DL" }), c("raudenbush1985", { model: "common" }), c("hazard-ratios-with-groups", { model: "common" })];

// Proposes, ticks everything that can be ticked, applies the settings of the case and runs.
export function runCase(k) {
  const table = A.parseTable(text(k.data)), det = A.detect(table), plan = P.propose(P.design(table, det));
  if (k.primary && plan.primary !== k.primary && !P.setPrimary(plan, k.primary)) throw new Error(k.id + ": cannot make " + k.primary + " the main analysis");
  for (const [id, set] of [["main", k.main], ...Object.entries(k.other)]) for (const [o, v] of Object.entries(set)) {
    const x = P.item(plan, id).options.find((q) => q.id === o); if (!x) throw new Error(`${k.id}: no option ${id}.${o}`);
    if (String(x.value) !== v && !P.setOption(plan, id, o, v)) throw new Error(`${k.id}: cannot set ${id}.${o} to ${v}`);
  }
  plan.items.forEach((i) => P.setOn(plan, i.id, true));
  return { table, det, plan, out: P.run(plan, table, det) };
}
