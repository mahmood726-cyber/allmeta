/* gsdesign/effect-scale-panel.js -- "Effect-scale sizing": from a clinical effect (hazard ratio, odds ratio / risk ratio /
 * risk difference, or mean difference) to the drift E[Z] and the events or subjects the design on this page needs.
 *
 * Sizes the design of the last "Compute boundaries" (window._almLastGSD): fixed-design size x the design's own inflation
 * factor, recomputed from its efficacy bounds. The existing "Sample size" panel (gsDesign nNormal / nBinomial / nEvents) is
 * unchanged; this panel adds the effect measures it does not take (odds ratio, risk ratio, hazard ratio with Freedman),
 * the drift, and, for rates, the size that gives the target power exactly.
 * Engine: shared/effect-scale-design.js, checked against rpact 5.0.0 getSampleSize* / getPower* and gsDesign 4.0.0
 * nEvents / nBinomial / nNormal on 14 designs (hub/shared/tests/unit/effect-scale-design.test.mjs). It does not claim to
 * improve on R: where R's size is rpact's fixed size x inflation, that value is shown first.
 */
(function (global) {
  "use strict";
  function mount() {
    var K = global.AlmPanelKit, E = global.AlmEffectScaleDesign, host = global.document && document.getElementById("es-mount");
    if (!host || host.__almReady || !K || !E || typeof host.replaceChildren !== "function" || typeof document.createTextNode !== "function") return;  // needs a real DOM (offline stub harnesses skip it)
    host.__almReady = true;
    var el = K.el;
    host.appendChild(el("h2", "Effect-scale sizing (hazard ratio, odds ratio, mean difference)", { id: "es-heading" }));
    host.setAttribute("aria-labelledby", "es-heading");
    host.appendChild(el("p", "Turns a clinical effect into the drift E[Z] at the maximum size and into the events (hazard ratio) or subjects (rates, means) the design above needs. Fixed-design formulas as rpact 5.0.0 and gsDesign 4.0.0; group-sequential size = fixed size × the inflation factor of the efficacy bounds shown above, as rpact. Checked against both on 14 designs (differences below 1e-5); R remains the reference. Efficacy-only designs: with a futility bound use the Sample size panel above.", { "class": "foot" }));
    var ep = K.field("Effect measure", "es-endpoint", "tte", { select: [["tte", "Hazard ratio (events)"], ["binary", "Binary outcome (subjects)"], ["continuous", "Mean difference (subjects)"]] });
    var eff = K.field("Hazard ratio (experimental / control)", "es-effect", "0.7");
    var meas = K.field("Binary effect measure", "es-measure", "oddsRatio", { select: [["oddsRatio", "Odds ratio"], ["riskRatio", "Risk ratio"], ["riskDifference", "Risk difference"]] });
    var p0 = K.field("Control event rate", "es-p0", "0.3");
    var sd = K.field("Standard deviation (continuous)", "es-sd", "1");
    var ratio = K.field("Allocation ratio n(experimental) / n(control)", "es-ratio", "1");
    var method = K.field("Events formula", "es-method", "schoenfeld", { select: [["schoenfeld", "Schoenfeld (rpact, gsDesign)"], ["freedman", "Freedman (differs; shown for comparison)"]] });
    var variance = K.field("Rate variance", "es-variance", "pooled", { select: [["pooled", "Pooled under H0 (rpact, gsDesign nBinomial)"], ["unpooled", "Unpooled (Wald)"]] });
    var box = el("div", null, { "class": "row2" });
    [ep, eff, meas, p0, sd, ratio, method, variance].forEach(function (f) { box.appendChild(f.label); });
    host.appendChild(box);
    var go = el("button", "Size this design on the effect scale", { type: "button", id: "es-run", "class": "primary" }), rb = el("button", "Download R script", { type: "button", id: "es-r" });
    rb.disabled = true;
    var status = el("p", "", { id: "es-status", "class": "summary", role: "status", "aria-live": "polite" }), out = el("div", null, { id: "es-out" });
    host.appendChild(go); host.appendChild(document.createTextNode(" ")); host.appendChild(rb); host.appendChild(status); host.appendChild(out);
    var last = null;

    function visibility() {
      var k = ep.input.value;
      eff.label.querySelector(".lbl").textContent = (k === "tte" ? "Hazard ratio (experimental / control)" : k === "binary" ? "Effect size (by measure below)" : "Mean difference (experimental − control)") + " ";
      eff.input.setAttribute("aria-label", k === "tte" ? "Hazard ratio" : k === "binary" ? "Binary effect size" : "Mean difference");
      meas.label.hidden = k !== "binary"; p0.label.hidden = k !== "binary"; variance.label.hidden = k !== "binary";
      sd.label.hidden = k !== "continuous"; method.label.hidden = k !== "tte";
    }
    ep.input.addEventListener("change", function () { visibility(); clear("Inputs changed: press the button to size the design."); });
    visibility();
    function clear(msg) { last = null; out.replaceChildren(); rb.disabled = true; status.textContent = msg || ""; }
    ["input", "change"].forEach(function (t) { box.addEventListener(t, function () { if (last) clear("Inputs changed: press the button to size the design."); }); });
    // the design on screen changed: withdraw
    global.AlmEffectScalePanel = { withdraw: function () { if (last) clear("The design changed: press Compute boundaries, then size it again."); } };

    function cfgFromInputs(G) {
      var o = G.opts, two = !!o.twoSided, k = ep.input.value;
      var cfg = { endpoint: k === "tte" ? "tte" : k, alpha: o.alpha, sided: two ? 2 : 1, power: 1 - o.beta, allocRatio: K.num(ratio.input.value, "Allocation ratio") };
      if (k === "tte") { cfg.hazardRatio = K.num(eff.input.value, "Hazard ratio"); cfg.tteMethod = method.input.value; }
      else if (k === "binary") { cfg.controlRate = K.num(p0.input.value, "Control event rate"); cfg[meas.input.value] = K.num(eff.input.value, "Effect size"); cfg.variance = variance.input.value; }
      else { cfg.delta = K.num(eff.input.value, "Mean difference"); cfg.sd = K.num(sd.input.value, "Standard deviation"); }
      return cfg;
    }
    function rScript(cfg, G, res) {
      var o = G.opts, rows = G.rows, K1 = rows.length, two = cfg.sided === 2, type = o.spend === "obf" ? "asOF" : o.spend === "pocock" ? "asP" : null;
      var L = ["# Effect-scale sizing (allmeta gsdesign page) -- R check with rpact and gsDesign", "library(rpact); library(gsDesign)",
        "alpha <- " + K.r17(cfg.alpha) + "  # " + (two ? "total two-sided" : "one-sided") + " level", "power <- " + K.r17(cfg.power), "r <- " + K.r17(cfg.allocRatio)];
      L.push("fixd <- getDesignGroupSequential(kMax = 1, alpha = alpha, sided = " + cfg.sided + ", beta = 1 - power)");
      if (type) L.push("gsd <- getDesignGroupSequential(kMax = " + K1 + ", informationRates = " + K.rvec(rows.map(function (r) { return r.infoFrac; })) + ", alpha = alpha, sided = " + cfg.sided + ", beta = 1 - power, typeOfDesign = \"" + type + "\")", "infl <- getDesignCharacteristics(gsd)$inflationFactor");
      else L.push("# the spending function of this design (" + o.spend + ") is not mapped here: only the fixed-design size is checked", "infl <- NA");
      if (cfg.endpoint === "tte") {
        L.push("hr <- " + K.r17(cfg.hazardRatio), "fixedR <- getSampleSizeSurvival(design = fixd, hazardRatio = hr, lambda2 = 0.05, accrualTime = c(0, 12), accrualIntensity = 200, allocationRatioPlanned = r)$eventsFixed", "gsDesign_events <- nEvents(hr = hr, alpha = alpha / " + cfg.sided + ", beta = 1 - power, ratio = r, sided = 1)");
        L.push("freedman <- (qnorm(1 - alpha / " + cfg.sided + ") + qnorm(power))^2 * (r * hr + 1)^2 / (r * (1 - hr)^2)", "cat(\"Schoenfeld fixed events: rpact\", fixedR, \" gsDesign\", gsDesign_events, \" page\", " + K.r17(res.fx.schoenfeld) + ", \"\\n\")", "cat(\"Freedman fixed events: R formula\", freedman, \" page\", " + K.r17(res.fx.freedman) + ", \"\\n\")");
      } else if (cfg.endpoint === "binary") {
        L.push("p0 <- " + K.r17(res.fx.p0), "p1 <- " + K.r17(res.fx.p1) + "  # from the " + meas.input.value + " entered on the page",
          "fixedR <- getSampleSizeRates(design = fixd, pi1 = p1, pi2 = p0, allocationRatioPlanned = r)$nFixed", "gsDesign_n <- nBinomial(p1 = p0, p2 = p1, alpha = alpha / " + cfg.sided + ", beta = 1 - power, ratio = r, sided = 1)",
          "cat(\"Fixed subjects (pooled): rpact\", fixedR, \" gsDesign\", gsDesign_n, \" page\", " + K.r17(res.fx.pooled) + ", \"\\n\")");
        if (type) L.push("gs <- getSampleSizeRates(design = gsd, pi1 = p1, pi2 = p0, allocationRatioPlanned = r)", "cat(\"Maximum subjects (rpact fixed x inflation): rpact\", gs$maxNumberOfSubjects, \" page\", " + K.r17(res.gs.nMaxApprox) + ", \"\\n\")",
          "pw <- getPowerRates(design = gsd, maxNumberOfSubjects = gs$maxNumberOfSubjects, pi1 = p1, pi2 = p0, allocationRatioPlanned = r, directionUpper = p1 > p0)", "cat(\"power at that size: rpact\", pw$overallReject, \" page \", " + K.r17(res.gs.powerAtApprox) + ", \"\\n\")");
      } else {
        L.push("delta <- " + K.r17(cfg.delta), "sd <- " + K.r17(cfg.sd), "fixedR <- getSampleSizeMeans(design = fixd, alternative = delta, stDev = sd, allocationRatioPlanned = r, normalApproximation = TRUE)$nFixed", "gsDesign_n <- nNormal(delta1 = delta, sd = sd, alpha = alpha / " + cfg.sided + ", beta = 1 - power, sided = 1, ratio = r)",
          "cat(\"Fixed subjects: rpact\", fixedR, \" gsDesign\", gsDesign_n, \" page\", " + K.r17(res.fx.n) + ", \"\\n\")");
        if (type) L.push("gs <- getSampleSizeMeans(design = gsd, alternative = delta, stDev = sd, allocationRatioPlanned = r, normalApproximation = TRUE)", "cat(\"Maximum subjects: rpact\", gs$maxNumberOfSubjects, \" page\", " + K.r17(res.gs.nMaxApprox) + ", \"\\n\")");
      }
      if (type) L.push("cat(\"Inflation factor: rpact\", infl, \" page\", " + K.r17(res.gs.inflationFactor) + ", \"\\n\")");
      return L.join("\n") + "\n";
    }
    function go1() {
      var G = global._almLastGSD;
      if (!G || !G.rows || !G.rows.length) { clear("Compute the boundaries first: this panel sizes the design shown above."); return; }
      var t = G.rows.design && G.rows.design.testType;
      if (t === 3 || t === 4 || G.opts.futility === "betaspend") { clear("This design has a futility bound: the effect-scale panel sizes efficacy-only designs. Use the Sample size panel above."); return; }
      var cfg, res;
      try {
        cfg = cfgFromInputs(G);
        var design = { infoFracs: G.rows.map(function (r) { return r.infoFrac; }), crit: G.rows.map(function (r) { return r.z_eff; }) };
        var fx = E.fixedSize(cfg), gs = E.groupSequential(cfg, design), nm = gs.nMax;
        res = { fx: fx, gs: gs, design: design, drift: E.drift(cfg, nm == null ? gs.nMaxApprox : nm), driftApprox: E.drift(cfg, gs.nMaxApprox) };
      } catch (e) { clear("Cannot size this design: " + (e.message || e)); return; }
      last = { cfg: cfg, G: G, res: res };
      var u = res.fx.unit === "events" ? "events" : "subjects", rows = [];
      res.design.infoFracs.forEach(function (f, i) { rows.push(["Look " + (i + 1), K.fmt(f, 3), K.fmt(res.gs.nMaxApprox * f, 2), String(Math.ceil(res.gs.nMaxApprox * f - 1e-9))]); });
      var s1 = "Fixed design: " + K.fmt(res.fx.n, 2) + " " + u + "; inflation factor " + K.fmt(res.gs.inflationFactor, 4) + "; maximum " + K.fmt(res.gs.nMaxApprox, 2) + " " + u + " (fixed × inflation, as rpact); drift E[Z] at the maximum = " + K.fmt(res.driftApprox, 4) + ".";
      status.textContent = s1;
      var parts = [K.table("Cumulative " + u + " at each look (maximum = fixed × inflation)", ["Look", "Info frac", "Cumulative " + u, "Rounded up"], rows, { id: "es-table" })];
      var notes = [];
      if (cfg.endpoint === "tte") notes.push("Schoenfeld " + K.fmt(res.fx.schoenfeld, 2) + " vs Freedman " + K.fmt(res.fx.freedman, 2) + " events: rpact and gsDesign use Schoenfeld" + (cfg.tteMethod === "freedman" ? "; the Freedman formula is selected here, so these sizes differ from R's." : "."));
      if (cfg.endpoint === "binary") {
        notes.push("Pooled-variance size " + K.fmt(res.fx.pooled, 2) + ", unpooled " + K.fmt(res.fx.unpooled, 2) + " subjects; rates " + K.fmt(res.fx.p0, 4) + " vs " + K.fmt(res.fx.p1, 4) + ".");
        notes.push("Power at the fixed × inflation size is " + K.fmt(res.gs.powerAtApprox, 4) + " (target " + K.fmt(cfg.power, 4) + "); for rates the drift is not proportional to √N, so that size can fall short. " + (res.gs.solved ? "Size solved from the exact power: " + K.fmt(res.gs.nMax, 2) + " subjects (drift " + K.fmt(res.drift, 4) + ")." : "No size within a factor of 4 reaches the target power."));
      }
      notes.forEach(function (n) { parts.push(el("p", n, { "class": "foot" })); });
      out.replaceChildren.apply(out, parts); rb.disabled = false;
    }
    go.addEventListener("click", go1);
    rb.addEventListener("click", function () { if (last) K.download("effect-scale-sizing-check.R", rScript(last.cfg, last.G, last.res), "text/plain"); });
    global.__almEffectScaleLast = function () { return last; };
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
})(typeof window !== "undefined" ? window : globalThis);
