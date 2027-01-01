// The networks and settings checked against R (netmeta 3.4-0, meta 8.3-0, metafor 4.8-0). Used by
// hub/shared/tests/unit/analysis-plan-network.test.mjs and by make-reference.mjs.
// The .csv files are published networks in arm format, taken from the R packages netmeta and metadat. EDGE networks are made up.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const root = new URL("../../../../", import.meta.url);
export const P = require(new URL("shared/analysis-plan.js", root).pathname);
export const A = require(new URL("shared/analyse-my-data.js", root).pathname);
const N = require(new URL("shared/analysis-plan-network.js", root).pathname);
const EX = require(new URL("analyse-my-data/examples.js", root).pathname);

const B = "study,treatment,events,total\n", M = "study,treatment,mean,sd,n\n";
export const EDGE = {
  "names-with-punctuation": B + `"Müller, 2001","Placebo, oral",20,100\n"Müller, 2001","Drug: A ""fast""",12,98\nO'Neil,"Placebo, oral",25,120\nO'Neil,"Médicament β",15,118\nS3,"Drug: A ""fast""",14,80\nS3,"Médicament β",10,82\nS4,"placebo,  oral",30,150\nS4,"Drug: A ""fast""",18,149\nS4,"Médicament β",16,152\nS5,"A vs B",16,152\nS5,"Médicament β",13,99\n`,
  "every-separator-in-use": B + "S1,Placebo : - _,20,100\nS1,A / +,12,98\nS2,Placebo : - _,25,120\nS2,B . | *,15,118\nS3,A / +,14,80\nS3,B . | *,10,82\nS4,Placebo : - _,30,150\nS4,A / +,18,149\n",
  "numbers-as-names": B + "1,1,20,100\n1,2,12,98\n2,1,25,120\n2,10,15,118\n3,2,14,80\n3,10,10,82\n4,1,30,150\n4,2,18,149\n",
  "two-treatments": B + "S1,Placebo,20,100\nS1,A,12,98\nS2,Placebo,25,120\nS2,A,15,118\nS3,Placebo,2,20\nS3,A,3,20\n",
  "chain-without-replication": B + "S1,Placebo,20,100\nS1,A,12,98\nS2,Placebo,25,120\nS2,B,15,118\nS3,B,14,80\nS3,C,10,82\n",
  "star": B + "S1,Placebo,20,100\nS1,A,12,98\nS2,Placebo,25,120\nS2,B,15,118\nS3,Placebo,14,80\nS3,A,10,82\nS4,Placebo,14,81\nS4,B,17,92\n",
  "one-three-arm-design": B + "S1,Placebo,20,100\nS1,A,12,98\nS1,B,25,120\nS2,Placebo,25,120\nS2,A,15,118\nS2,B,13,99\n",
  "empty-cells": B + "S1,Placebo,0,50\nS1,A,0,48\nS1,B,3,51\nS2,Placebo,5,60\nS2,A,2,61\nS3,A,0,40\nS3,B,4,41\nS4,Placebo,30,30\nS4,B,25,31\nS5,Placebo,0,20\nS5,A,0,20\nS6,Placebo,4,44\nS6,B,6,43\nS7,A,3,33\nS7,B,33,33\nS7,Placebo,5,35\nS8,A,9,9\nS8,B,9,9\n",
  "four-arm-study": M + "S1,Placebo,10,2,12\nS1,A,12,2.5,11\nS1,B,13,2.1,10\nS1,C,9,3,14\nS2,Placebo,9,2,30\nS2,A,11,2.6,31\nS3,B,14,2.1,20\nS3,C,11,1.9,22\nS4,Placebo,10,2,8\nS4,B,12,3,9\nS4,C,10,3,9\nS5,A,10,2,8\nS5,C,12,3,9\n",
  "two-separate-networks": B + "S1,Placebo,20,100\nS1,A,12,98\nS2,Placebo,25,120\nS2,A,15,118\nS3,B,14,80\nS3,C,10,82\nS4,B,30,150\nS4,C,18,149\n",
  // one row per comparison, the first treatment compared with the second, as netmeta takes them
  "hazard-ratios": "Trial,treat1,treat2,HR,lower,upper\nT1,A,Control,0.75,0.60,0.94\nT2,A,Control,0.82,0.66,1.02\nT3,B,Control,0.68,0.50,0.92\nT4,control,B,1.30,1.01,1.67\nT5,A,B,1.10,0.85,1.42\nT6,C,B,0.95,0.71,1.27\nT7,A,Control,0.78,0.60,1.01\nT7,C,Control,0.66,0.50,0.87\nT7,A,C,1.18,0.89,1.56\nT8,C,Control,0.71,0.52,0.97\n",
  "effects-one-set-each-way": "studlab;treat1;treat2;TE;seTE\nS1;A;P;-0,4;0,2\nS2;P;A;0,3;0,25\nS3;B;P;-0,6;0,3\nS4;B;A;-0,1;0,2\nS5;B;P;-0,2;0,22\n",
  "two-groups-per-row": "study,treatment1,treatment2,events1,n1,events2,n2\nS1,A,Placebo,12,98,20,100\nS1,B,Placebo,25,120,20,100\nS1,A,B,12,98,25,120\nS2,A,Placebo,15,118,25,120\nS3,B,Placebo,13,99,22,101\nS4,A,B,9,80,14,82\nS5,Placebo,B,18,90,11,88\n",
};
// A network of means again, now given as the differences and standard errors between its arms, as meta::pairwise() writes them. The
// standard errors of standardised differences from a study with four arms are not sums of one variance per arm.
function asContrasts(name, measure, digits) {
  const t = A.parseTable(text(name)), R = N.read(t, A.detect(t), measure), L = ["studlab,treat1,treat2,TE,seTE"];
  N.contrasts(R).forEach((x) => L.push([x.study, x.t2, x.t1, ...[x.est, x.se].map((v) => digits ? Math.trunc(v * 10 ** digits) / 10 ** digits : v)].map((v) => JSON.stringify(v)).join(","))); return L.join("\n") + "\n";
}
const DERIVED = { "senn2013-as-differences": ["senn2013", "MD"], "four-arm-study-as-smd": ["four-arm-study", "SMD"], "four-arm-study-as-smd-cut": ["four-arm-study", "SMD", 2] };
export const REAL = ["baker2009", "dogliotti2014", "dong2013", "franchini2012", "gurusamy2011", "hasselblad1998", "linde2015", "senn2013", "stowe2010", "woods2010"];
export function text(name) { return EDGE[name] || (DERIVED[name] ? asContrasts(...DERIVED[name]) : null) || (name === "example" ? EX.network.text : readFileSync(new URL(name + ".csv", import.meta.url), "utf8")); }

const c = (data, main, other) => ({ id: data + Object.values(main || {}).map((v) => "~" + v).join(""), data, main: main || {}, other: other || {} });
export const CASES = [c("example"), ...REAL.map((d) => c(d)),
  c("hasselblad1998", { measure: "RD", estimator: "ML" }), c("dogliotti2014", { measure: "RR", estimator: "DL" }), c("gurusamy2011", { measure: "RR" }, { rank: { good: "high" }, small: { test: "se" } }), c("dong2013", { model: "common" }),
  c("senn2013", { measure: "MD", reference: "metformin" }), c("franchini2012", { measure: "MD", estimator: "DL" }), c("stowe2010", { estimator: "ML" }), c("woods2010", { measure: "RD", pi: "yes" }),
  ...Object.keys(EDGE).map((d) => c(d)), c("names-with-punctuation", { reference: "A vs B", model: "common" }), c("two-treatments", { model: "common" }), c("star", { estimator: "DL" }),
  c("empty-cells", { measure: "RR" }), c("empty-cells", { measure: "RD" }), c("four-arm-study", { measure: "MD" }), c("four-arm-study", { estimator: "ML", reference: "C" }),
  c("senn2013-as-differences"), c("senn2013-as-differences", { estimator: "DL", reference: "metformin" }), c("hazard-ratios", { estimator: "ML" }, { rank: { good: "high" } }), c("two-groups-per-row", { measure: "RR" }),
  c("four-arm-study-as-smd"), c("four-arm-study-as-smd", { estimator: "DL" }), c("four-arm-study-as-smd", { model: "common" }), c("four-arm-study-as-smd-cut"), c("four-arm-study-as-smd-cut", { estimator: "DL" })];

// Proposes, ticks everything that can be ticked, applies the settings of the case and runs.
export function runCase(k) {
  const table = A.parseTable(text(k.data)), det = A.detect(table), plan = P.propose(P.design(table, det));
  for (const [id, set] of [["main", k.main], ...Object.entries(k.other)]) for (const [o, v] of Object.entries(set)) if (P.item(plan, id).options.find((x) => x.id === o).value !== v && !P.setOption(plan, id, o, v)) throw new Error(`${k.id}: no option ${id}.${o} = ${v}`);
  plan.items.forEach((i) => P.setOn(plan, i.id, true));
  return { table, det, plan, out: P.run(plan, table, det) };
}
