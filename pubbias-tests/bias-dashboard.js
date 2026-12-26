/* AlmBiasDashboard: one-glance summary of the small-study-effects results already computed on this page.
 * build(input) -> { state, headline, rule, nFlag, nTests, tests[], adjustments[], notes[] }   (pure; no DOM)
 *
 * RULE. Only the asymmetry TESTS vote: Egger (Peters for binary), Begg-Mazumdar, Thompson-Sharp, and the Vevea-Hedges selection-model
 * likelihood-ratio test, each at 0.05. "At least 2 flag" is called a flag; exactly 1 is called a disagreement (inconclusive); 0 is none.
 * Trim-and-fill and PET/PEESE are ADJUSTMENTS, not tests, and never vote.
 * WHY. Simulated (benchmark/beyond-r/bias-dashboard/, 2000 replications per cell, k = 10, 20, 50): "any of the 4 flags" has a type I error
 * of 10.8-13.8% (about 2.5 times the nominal 5%); "at least 2 of 4" has 2.9-5.1%; trim-and-fill imputes at least one study in 46-68% of
 * datasets with no bias at all, so it cannot be a flag. No combination beat the best single test for the mechanism that generated the
 * bias (the selection-model test is strongest against selection on significance, Thompson-Sharp/Egger against small-study effects), so
 * the dashboard does not claim more power than a well-chosen single test; it saves having to choose in advance and keeps the error rate. */
(function (global) {
  "use strict";
  var ALPHA = 0.05;
  var RULE = "A flag needs at least 2 of the asymmetry tests listed to reject at 0.05; one alone is reported as a disagreement. Trim-and-fill and PET/PEESE are adjustments and never count. In simulation (k = 10 to 50, no bias) this rule rejected 2.9% to 5.1% of the time; counting any single test rejected 10.8% to 13.8%.";
  function fin(x) { return typeof x === "number" && isFinite(x); }
  function dirText(stat, pos, neg) { return !fin(stat) || stat === 0 ? "" : (stat > 0 ? pos : neg); }

  function build(inp) {
    var k = inp.k, binary = !!inp.binary, tests = [], notes = [], adj = [];
    function add(id, name, r, dirPos, dirNeg) {
      if (!r || !fin(r.p)) { tests.push({ id: id, name: name, p: null, flag: null, direction: "", note: "not computed" }); return; }
      tests.push({ id: id, name: name, p: r.p, flag: r.p < ALPHA, direction: r.p < ALPHA ? dirText(r.stat, dirPos, dirNeg) : "" });
    }
    if (binary) add("peters", "Peters (log odds ratio)", inp.peters, "small studies lean towards higher log odds ratios", "small studies lean towards lower log odds ratios");
    else add("egger", "Egger regression", inp.egger, "small studies lean towards higher effects", "small studies lean towards lower effects");
    add("begg", "Begg-Mazumdar rank correlation", inp.begg, "positive rank correlation between effect and variance", "negative rank correlation between effect and variance");
    add("thompson", "Thompson-Sharp meta-regression on SE", inp.thompson, "effect rises with SE", "effect falls with SE");
    add("sel", "Selection model (Vevea-Hedges) LRT", inp.sel, "", "");
    var counted = tests.filter(function (t) { return t.flag !== null; }), nFlag = counted.filter(function (t) { return t.flag; }).length, nTests = counted.length;
    var state, headline, small = k < 10 ? " With fewer than 10 studies these tests are unreliable (Sterne 2011), so treat this as a prompt to look, not a result." : "";
    if (nTests < 2) { state = "insufficient"; headline = "Too few of the tests could be computed (" + nTests + ") to say anything about agreement."; }
    else if (nFlag >= 2) { state = "flag"; headline = nFlag + " of " + nTests + " tests flag funnel asymmetry: evidence of small-study effects. This is not proof of publication bias; other causes (heterogeneity, true differences between small and large studies) produce the same pattern." + small; }
    else if (nFlag === 1) { state = "disagree"; headline = "The tests disagree: 1 of " + nTests + " flags asymmetry. One test alone is not called a finding (it would be wrong about 1 time in 10 with no bias at all)." + small; }
    else { state = "none"; headline = "None of the " + nTests + " tests flags asymmetry at 0.05. That is not evidence of no bias, particularly with few studies." + small; }
    if (binary) notes.push("For binary data Peters replaces Egger (Egger is unreliable for log odds ratios). The agreement rule was not simulated for binary data; the simulation used continuous effects with standard errors, so its error rates are only a guide here.");
    notes.push("Selection-model test: its p-value and adjusted estimate agree with metafor selmodel on the 169 corpus data sets (one step at p = 0.025, ML). In the simulation it was the strongest test against selection on significance and the weakest against small-study effects.");

    var u = inp.unadjusted;
    function row(id, name, est, note) { if (fin(est)) adj.push({ id: id, name: name, est: est, delta: u && fin(u.est) ? est - u.est : null, note: note || "" }); }
    var tf = inp.trimfill; if (tf) row("trimfill", "Trim-and-fill", tf.est, tf.k0 + " stud" + (tf.k0 === 1 ? "y" : "ies") + " imputed (imputes at least one study in about half of datasets with no bias)");
    if (inp.pet) row("pet", "PET (effect at SE = 0)", inp.pet.est, "intercept test p = " + (fin(inp.pet.p) ? inp.pet.p.toFixed(3) : "NA"));
    if (inp.peese) row("peese", "PEESE (effect at SE = 0, variance)", inp.peese.est, "");
    if (inp.conditional && fin(inp.conditional.est)) row("conditional", "PET-PEESE (conditional)", inp.conditional.est, inp.conditional.choice + " chosen by the PET intercept test");
    if (inp.sel) row("selmodel", "Selection model", inp.sel.mu, "one step at p = 0.025, ML");
    return { state: state, headline: headline, rule: RULE, nFlag: nFlag, nTests: nTests, k: k, tests: tests, adjustments: adj, unadjusted: u || null, notes: notes };
  }
  var api = { build: build, RULE: RULE, ALPHA: ALPHA };
  global.AlmBiasDashboard = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
