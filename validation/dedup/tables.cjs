"use strict";
// Markdown tables for RESULTS.md from rescore.cjs output.  node tables.cjs <scores.json>
const o = JSON.parse(require("fs").readFileSync(process.argv[2], "utf8")), f = x => x.toFixed(4).replace(/^0/, ""), d = x => (x < 0 ? "-" : "+") + Math.abs(x).toFixed(4).replace(/^0/, "");
const NAME = { rules: "page, Rules engine, year tolerance 0", rulesUI: "page, Rules engine, form defaults (tolerance 1)", learnedShipped: "page, learned, shipped weights (NOT held out)", learnedLoso: "page, learned, held out", nested: "tuned matcher, held out (not in the page)", asysd: "ASySD 0.4.7" };
const verdict = ([lo, hi]) => (lo > 0 ? "win" : hi < 0 ? "lose" : "tie");
console.log("| Set (records) | Method | TP | FP | FN | Precision | Recall | F1 (95% CI) | Record P / R / F1 |\n|---|---|--:|--:|--:|--:|--:|---|---|");
for (const [s, v] of Object.entries(o.sets)) for (const [k, m] of Object.entries(v.methods)) {
  const ci = k === "asysd" ? Object.values(v.vsAsysd)[0].ciB : v.vsAsysd[k].ciA;
  console.log(`| ${s} (${v.n}) | ${NAME[k]} | ${m.tp} | ${m.fp} | ${m.fn} | ${f(m.P)} | ${f(m.R)} | ${f(m.F1)} (${f(ci[0])} to ${f(ci[1])}) | ${f(m.recP)} / ${f(m.recR)} / ${f(m.recF1)} |`);
}
console.log("\n| Set | Method | F1 minus ASySD, pair (95% CI) | Pair result | F1 minus ASySD, record (95% CI) | Record result |\n|---|---|---|---|---|---|");
for (const [s, v] of Object.entries(o.sets)) for (const [k, c] of Object.entries(v.vsAsysd)) {
  const a = v.methods[k], b = v.methods.asysd;
  console.log(`| ${s} | ${NAME[k]} | ${d(a.F1 - b.F1)} (${d(c.pairDiff[0])} to ${d(c.pairDiff[1])}) | ${verdict(c.pairDiff)} | ${d(a.recF1 - b.recF1)} (${d(c.recDiff[0])} to ${d(c.recDiff[1])}) | ${verdict(c.recDiff)} |`);
}
console.log("\n| Set | Tuned minus current learned, both held out: pair F1 (95% CI) | record F1 (95% CI) |\n|---|---|---|");
for (const [s, v] of Object.entries(o.sets)) if (v.nestedVsLearnedLoso) { const a = v.methods.nested, b = v.methods.learnedLoso, c = v.nestedVsLearnedLoso; console.log(`| ${s} | ${d(a.F1 - b.F1)} (${d(c.pairDiff[0])} to ${d(c.pairDiff[1])}) | ${d(a.recF1 - b.recF1)} (${d(c.recDiff[0])} to ${d(c.recDiff[1])}) |`); }
