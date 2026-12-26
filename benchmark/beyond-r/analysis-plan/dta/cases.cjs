// The data sets and settings on which the diagnostic accuracy plan is compared with R. Used by make-reference.cjs and by
// hub/shared/tests/unit/analysis-plan-dta.test.mjs. Every analysis that can be ticked is ticked.
"use strict";
const fs = require("fs"), path = require("path"), root = path.resolve(__dirname, "../../../..");
const P = require(path.join(root, "shared/analysis-plan.js")), A = require(path.join(root, "shared/analyse-my-data.js")), E = require(path.join(root, "analyse-my-data/examples.js"));
const read = (n) => fs.readFileSync(path.join(__dirname, n + ".csv"), "utf8").replace(/\r\n/g, "\n"), rows = (t, a, b) => { const l = t.trim().split("\n"); return [l[0]].concat(l.slice(a, b + 1)).join("\n") + "\n"; };
const real = ["auditc", "dementia", "iaq", "kearon1998", "saq", "skin-tests", "smoking"];
const text = { example: E.dta.text }; real.forEach((n) => { text[n] = read(n); });
text["auditc-1-to-4"] = rows(text.auditc, 1, 4); text["auditc-1-to-3"] = rows(text.auditc, 1, 3); text["auditc-6-7"] = rows(text.auditc, 6, 7); text["auditc-7"] = rows(text.auditc, 7, 7); // 4, 3, 2 (one empty cell) and 1 studies
// "other": every option set to a choice that is not the proposed one, and the exact-count model as the main analysis
function plan(name, other) {
  const t = A.parseTable(text[name]), det = A.detect(t), p = P.propose(P.design(t, det));
  p.items.forEach((i) => { P.setOn(p, i.id, true); if (other) i.options.forEach((o) => { const c = o.id === "pre" ? 0.5 : o.choices.filter((x) => x[0] !== o.advised)[0][0]; P.setOption(p, i.id, o.id, c); }); });
  if (other) P.setPrimary(p, "exact"); return { plan: p, table: t, det, out: P.run(p, t, det) };
}
const cases = []; Object.keys(text).forEach((n) => { cases.push([n, false], [n, true]); });
module.exports = { P, A, E, text, real, plan, cases, id: (c) => c[0] + (c[1] ? ", other options" : "") };
