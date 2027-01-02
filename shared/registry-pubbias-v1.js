/* shared/registry-pubbias-v1.js — registry-aware publication bias.
 *
 * Integrated idea from the glp1-obesity-mbnma registry-pubbias arm. Ordinary
 * publication-bias methods (Egger / trim-fill / Copas) can only INFER missing
 * evidence from the published funnel — low power, and they cannot tell true
 * suppression from look-alike small-study heterogeneity. The trial registry
 * turns this into a MEASUREMENT problem: the posted-but-unpublished "ghost"
 * trials are OBSERVED, so the bias is measured directly (published-only pool vs
 * registry-complete pool), and that ground truth DISAMBIGUATES the inference —
 * catching both missed bias and SPURIOUS trim-fill "corrections".
 *
 * Reuses the audited engines: AlmMaCore.pool (Paule-Mandel RE) + AlmEgger. It
 * computes nothing new — it measures, then compares to what inference concludes.
 * Pure + dual-mode. Browser global: window.AlmRegistryPubbias.
 *
 * Inputs: published / ghosts = [{label, est, se}] on the analysis scale.
 */
(function (global) {
  "use strict";

  // A missing value (null, blank, NA) is not 0: the global isFinite(null) and isFinite("") are true (Codex #852).
  function num(v) { return typeof v === "number" ? isFinite(v) : typeof v === "string" && v.trim() !== "" && isFinite(Number(v)); }
  function clean(rows) { return (rows || []).filter(function (r) { return r && num(r.est) && num(r.se) && r.se > 0; }).map(function (r) { return Object.assign({}, r, { est: +r.est, se: +r.se }); }); }
  function pool(rows) {
    if (!global.AlmMaCore || rows.length < 1) return null;
    return global.AlmMaCore.pool(rows.map(function (r) { return r.est; }), rows.map(function (r) { return r.se * r.se; }), { method: "PM", pi: true });
  }
  // A shift that rounds to zero is "0.00", not "-0.00".
  function signed(x, dp) { var s = x.toFixed(dp); if (Number(s) === 0) return (0).toFixed(dp); return (x > 0 ? "+" : "") + s; }
  // piLo/piHi: 95% prediction interval, mu +/- t_{k-1} sqrt(tau2 + SE^2) (Cochrane Handbook v6.5); null for k < 2.
  function summ(p, k) { return p ? { mu: p.mu, se: p.se, ciLo: p.ciLo, ciHi: p.ciHi, tau2: p.tau2, i2: p.I2, k: k,
    piLo: p.piLo != null ? p.piLo : null, piHi: p.piHi != null ? p.piHi : null } : null; }

  function assess(input) {
    input = input || {};
    var published = clean(input.published), ghosts = clean(input.ghosts);
    var labels = new Set(), warnings = [];
    for (var i = 0; i < published.length; i++) {
      var label = String(published[i].label == null ? "" : published[i].label).trim();
      if (!label) continue;   // rows without a name can't be told apart; they are pooled as given
      if (labels.has(label)) return { ok: false, error: 'Duplicate label "' + label + '". Use a unique label for each study.' };
      labels.add(label);
    }
    ghosts.forEach(function (r) {
      var label = String(r.label == null ? "" : r.label).trim();
      if (label && labels.has(label)) warnings.push('Ghost label "' + label + '" also appears in the published studies. Check whether this is the same study; it is counted in both sets.');
    });
    if (published.length < 2) return { ok: false, error: "need ≥2 published studies" };
    var pub, complete;
    try { pub = pool(published); complete = pool(published.concat(ghosts)); }
    catch (e) { return { ok: false, error: "The studies could not be pooled (" + (e && e.message ? e.message : e) + "); check for extremely large effects or SEs." }; }
    if (!pub) return { ok: false, error: "AlmMaCore (pooling engine) not loaded" };

    var hasGhostData = ghosts.length > 0;
    var measuredShift = (hasGhostData && complete) ? complete.mu - pub.mu : 0;
    // a shift is "meaningful" if the registry-complete mean leaves the published 95% CI
    var meaningfulShift = Math.abs(measuredShift) > 1.96 * pub.se;

    var eg = global.AlmEgger ? global.AlmEgger.eggerTest(published.map(function (r) { return { y: r.est, se: r.se }; })) : null;
    var eggerAsym = !!(eg && eg.p < 0.10);
    // No test (fewer than 3 studies, or every SE equal) is not evidence of symmetry.
    var NO_EGGER = "Egger's test is not available (it needs at least 3 studies with different SEs), so funnel asymmetry is not assessed";

    // Decimals for effects: 2, and more when the published interval is narrow, so a pool of -0.0121 that moves to -0.0092
    // is not reported as a shift "from -0.01 to -0.01 (+0.00)".
    var half = (pub.ciHi - pub.ciLo) / 2;
    var dp = half > 0 && isFinite(half) ? Math.min(12, Math.max(2, 1 - Math.floor(Math.log10(half)))) : 2;

    var classification, verdict;
    if (!hasGhostData) {
      classification = "inference-only";
      verdict = eggerAsym
        ? "No observed ghost trials supplied — only Egger inference is available; it flags asymmetry (p=" + eg.p.toFixed(3) + ") but cannot separate true suppression from small-study heterogeneity. Add the registry's posted-but-unpublished trials to MEASURE the bias directly."
        : "No observed ghosts; " + (eg ? "Egger shows no asymmetry (p=" + eg.p.toFixed(3) + ")" : NO_EGGER) + ". Whether unpublished trials exist is unknown — check the registry (CT.gov) for completed-but-unreported trials.";
    } else if (meaningfulShift) {
      classification = "measured-bias";
      verdict = "MEASURED reporting bias: adding the observed ghost trial(s) shifts the pool from " + pub.mu.toFixed(dp) + " to " + complete.mu.toFixed(dp) + " (" + signed(measuredShift, dp) + "), beyond the published-set precision. A real missing-evidence effect — measured, not inferred.";
    } else if (eggerAsym) {
      classification = "spurious-asymmetry";
      verdict = "Egger flags funnel asymmetry (p=" + eg.p.toFixed(3) + ") on the published set — but the registry OBSERVES the ghost trial(s), whose pooled contribution is negligible (shift " + signed(measuredShift, dp) + ", within published precision). The asymmetry is small-study HETEROGENEITY, not suppression: a trim-and-fill correction here would be SPURIOUS. The registry prevents a wrong 'correction'.";
    } else {
      classification = "no-bias";
      verdict = "No meaningful reporting bias: the observed ghost trial(s) barely move the pool (shift " + signed(measuredShift, dp) + ")" + (eg ? " and Egger shows no asymmetry (p=" + eg.p.toFixed(3) + ")." : ". " + NO_EGGER + ".");
    }

    return {
      ok: true,
      warnings: warnings,
      published: summ(pub, published.length),
      complete: summ(complete, published.length + ghosts.length),
      decimals: dp, shiftText: signed(measuredShift, dp),
      measuredShift: measuredShift, meaningfulShift: meaningfulShift, hasGhostData: hasGhostData,
      egger: eg ? { intercept: eg.intercept, p: eg.p, k: eg.k } : null, eggerAsymmetry: eggerAsym,
      classification: classification, verdict: verdict
    };
  }

  var api = { assess: assess };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmRegistryPubbias = api;
})(typeof window !== "undefined" ? window : globalThis);
