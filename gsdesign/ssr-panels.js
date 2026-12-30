/* gsdesign/ssr-panels.js -- two sample-size re-estimation panels beside the page's Monte Carlo "Adaptive simulation":
 *
 *  (1) #pz-mount "Promising-zone re-estimation (exact, two looks)": the design above must be a one-sided two-look design without
 *      futility. Enlarges the second stage when conditional power at the interim lies in [cpLow, cpHigh), by the Cui-Hung-Wang
 *      weighted statistic (type I error kept) or by the conventional statistic of the enlarged trial (Chen, DeMets, Lan 2004), and
 *      gives power and type I error by one-dimensional numerical integration, not simulation. Engine: shared/ssr-promising.js.
 *  (2) #ts-mount "Two-sided design with futility wedge and re-estimation": its own two-sided Lan-DeMets design, optionally with an
 *      inner futility wedge (beta spending, binding or non-binding), exact operating characteristics, and the same
 *      re-estimation rule applied to |Z|. Engine: shared/ssr-twosided.js.
 *
 * R: neither re-estimation rule is implemented by any R package, so they are checked by exact integration, simulation and
 * internal identities (hub/shared/tests/unit/ssr-promising.test.mjs, ssr-twosided.test.mjs), not against R. The two-sided
 * designs WITHOUT a wedge match rpact 5.0.0 / gsDesign 4.0.0 boundaries, inflation and ASN (differences below 2e-6) on 19 designs; the
 * R script downloaded here checks exactly that part and, for the re-estimation, recomputes the same integral in base R.
 */
(function (global) {
  "use strict";
  function mount() {
    var K = global.AlmPanelKit, doc = global.document;
    if (!K) return;
    pzPanel(K, doc.getElementById("pz-mount"));
    tsPanel(K, doc.getElementById("ts-mount"));
  }
  var COMMON_NOTE = " The re-estimation rules have no R implementation, so they are not 'R-validated': they are checked by exact integration, simulation and identities, and their numbers are the page's own.";

  // ------------------------------------------------------------------ (1) promising zone, one-sided two-look
  function pzPanel(K, host) {
    var S = global.AlmSsrPromising;
    if (!host || host.__almReady || !S || typeof host.replaceChildren !== "function" || typeof document.createTextNode !== "function") return;  // needs a real DOM
    host.__almReady = true;
    var el = K.el;
    host.appendChild(el("h2", "Promising-zone re-estimation (exact, two looks)", { id: "pz-heading" }));
    host.setAttribute("aria-labelledby", "pz-heading");
    host.appendChild(el("p", "For the one-sided two-look design above (no futility): if conditional power at the interim lies in the promising zone the second stage is enlarged to reach the target, up to a cap. Power and type I error are computed by numerical integration, not simulation. The weighted (Cui–Hung–Wang) statistic keeps the type I error; the conventional statistic of the enlarged trial does not." + COMMON_NOTE, { "class": "foot" }));
    var thetas = K.field("Drift E[Z] at full information (list)", "pz-theta", "0, 2.0, 2.5, 3.0");
    var low = K.field("Promising zone: lower conditional power", "pz-cplow", "0.36"), high = K.field("Promising zone: upper conditional power", "pz-cphigh", "0.8");
    var tgt = K.field("Target conditional power", "pz-target", "0.8"), fold = K.field("Cap: maximum total information / plan", "pz-fold", "2");
    var box = el("div", null, { "class": "row2" });
    [thetas, low, high, tgt, fold].forEach(function (f) { box.appendChild(f.label); }); host.appendChild(box);
    var go = el("button", "Compute exact operating characteristics", { type: "button", id: "pz-run", "class": "primary" }), rb = el("button", "Download R script", { type: "button", id: "pz-r" });
    rb.disabled = true;
    var status = el("p", "", { id: "pz-status", "class": "summary", role: "status", "aria-live": "polite" }), out = el("div", null, { id: "pz-out" });
    [go, document.createTextNode(" "), rb, status, out].forEach(function (n) { host.appendChild(n); });
    var last = null;
    function clear(msg) { last = null; out.replaceChildren(); rb.disabled = true; status.textContent = msg || ""; }
    ["input", "change"].forEach(function (t) { box.addEventListener(t, function () { if (last) clear("Inputs changed: press the button."); }); });
    global.AlmPzPanel = { withdraw: function () { if (last) clear("The design changed: press Compute boundaries, then compute again."); } };
    function rScript(L) {
      var s = ["# Promising-zone re-estimation, exact integral (allmeta gsdesign page) -- no R package implements this rule; this is an independent base-R evaluation of the same integral",
        "t1 <- " + K.r17(L.t1) + "; zEff <- " + K.rvec(L.zEff) + "; cpLow <- " + K.r17(L.o.ssrCPLow) + "; cpHigh <- " + K.r17(L.o.ssrCPHigh) + "; target <- " + K.r17(L.o.ssrTargetCP) + "; maxFold <- " + K.r17(L.o.ssrMaxFold),
        "cK <- zEff[2]; R <- 1 - t1; zt <- qnorm(target)",
        "factor <- function(z, method) {", "  cp <- 1 - pnorm((cK - z / sqrt(t1)) / sqrt(R)); if (!(z > 0 && cp >= cpLow && cp < cpHigh)) return(1)",
        "  th <- z / sqrt(t1); Rmax <- maxFold - t1",
        "  if (method == 'chw') { need <- (cK - z * sqrt(t1)) / sqrt(R) + zt; Rn <- if (need > 0) need^2 / th^2 else R } else {",
        "    gap <- function(x) (cK * sqrt(t1 + x) - z * sqrt(t1)) / sqrt(x) - th * sqrt(x) + zt",
        "    Rn <- if (gap(R) <= 0) R else if (gap(Rmax) > 0) Rmax else uniroot(gap, c(R, Rmax), tol = 1e-12)$root }",
        "  min(max(Rn, R), Rmax) / R }",
        "pow <- function(theta, method, ssr = TRUE, n = 200000) {", "  m1 <- theta * sqrt(t1); pEarly <- 1 - pnorm(zEff[1] - m1)",
        "  lo <- min(m1, 0) - 9; hi <- zEff[1]; h <- (hi - lo) / n; z1 <- lo + (0:n) * h; B1 <- z1 * sqrt(t1)",
        "  s <- if (ssr) sapply(z1, factor, method = method) else rep(1, n + 1)",
        "  pf <- if (method == 'chw') 1 - pnorm((cK - B1 - theta * sqrt(s) * R) / sqrt(R)) else 1 - pnorm((cK * sqrt(t1 + s * R) - B1 - theta * s * R) / (sqrt(s) * sqrt(R)))",
        "  w <- c(1, rep(c(4, 2), length.out = n - 1), 1); pEarly + sum(w * dnorm(z1 - m1) * pf) * h / 3 }",
        "theta <- " + K.rvec(L.thetas), "page <- list(none = " + K.rvec(L.rows.map(function (r) { return r.none; })) + ", chw = " + K.rvec(L.rows.map(function (r) { return r.chw; })) + ", promising = " + K.rvec(L.rows.map(function (r) { return r.prom; })) + ")",
        "r <- rbind(none = sapply(theta, pow, method = 'chw', ssr = FALSE), chw = sapply(theta, pow, method = 'chw'), promising = sapply(theta, pow, method = 'promising'))",
        "print(round(r, 6)); cat('max |page - R| =', max(abs(r - rbind(page$none, page$chw, page$promising))), '\\n')"];
      return s.join("\n") + "\n";
    }
    go.addEventListener("click", function () {
      var G = global._almLastGSD;
      if (!G || !G.rows || !G.rows.length) { clear("Compute the boundaries first."); return; }
      var t = G.rows.design && G.rows.design.testType;
      if (G.opts.twoSided || G.rows.length !== 2 || t === 3 || t === 4 || G.opts.futility === "betaspend") { clear("This panel needs a one-sided two-look design without futility (set Looks = 2, one-sided, futility off). Use the two-sided panel below for two-sided designs."); return; }
      var th, o;
      try {
        th = K.numList(thetas.input.value, "Drift list");
        o = { ssrCPLow: K.num(low.input.value, "Lower conditional power"), ssrCPHigh: K.num(high.input.value, "Upper conditional power"), ssrTargetCP: K.num(tgt.input.value, "Target conditional power"), ssrMaxFold: K.num(fold.input.value, "Cap") };
        if (!(o.ssrCPLow >= 0 && o.ssrCPHigh <= 1 && o.ssrCPLow < o.ssrCPHigh)) throw new Error("The promising zone needs 0 ≤ lower < upper ≤ 1.");
        if (!(o.ssrTargetCP > 0 && o.ssrTargetCP < 1)) throw new Error("Target conditional power must be in (0, 1).");
        if (!(o.ssrMaxFold >= 1)) throw new Error("The cap must be at least 1.");
        if (th.length > 20) throw new Error("At most 20 drift values.");
      } catch (e) { clear("Cannot compute: " + e.message); return; }
      var t1 = G.rows[0].infoFrac, zEff = [G.rows[0].z_eff, G.rows[1].z_eff], rows = [];
      th.forEach(function (x) {
        rows.push({ theta: x, none: S.exactTwoLook(x, t1, zEff, { isSSR: false, ssrMethod: "cp" }), chw: S.exactTwoLook(x, t1, zEff, Object.assign({ ssrMethod: "cp" }, o)), prom: S.exactTwoLook(x, t1, zEff, Object.assign({ ssrMethod: "promising" }, o)) });
      });
      last = { t1: t1, zEff: zEff, o: o, thetas: th, rows: rows };
      out.replaceChildren(K.table("Rejection probability (one-sided) by exact integration; drift 0 = type I error", ["Drift E[Z]", "No re-estimation", "Weighted (CHW) statistic", "Conventional statistic"],
        rows.map(function (r) { return [K.fmt(r.theta, 3), K.fmt(r.none, 5), K.fmt(r.chw, 5), K.fmt(r.prom, 5)]; }), { id: "pz-table" }));
      status.textContent = "Interim at information fraction " + K.fmt(t1, 3) + ", bounds " + K.fmt(zEff[0], 4) + " and " + K.fmt(zEff[1], 4) + ". The weighted statistic keeps the type I error at its planned value; the conventional statistic may exceed it.";
      rb.disabled = false;
    });
    rb.addEventListener("click", function () { if (last) K.download("promising-zone-check.R", rScript(last), "text/plain"); });
    global.__almPzLast = function () { return last; };
  }

  // ------------------------------------------------------------------ (2) two-sided design, futility wedge, SSR
  function tsPanel(K, host) {
    var T = global.AlmSsrTwoSided;
    if (!host || host.__almReady || !T || typeof host.replaceChildren !== "function" || typeof document.createTextNode !== "function") return;  // needs a real DOM
    host.__almReady = true;
    var el = K.el;
    host.appendChild(el("h2", "Two-sided design with futility wedge and sample-size re-estimation", { id: "ts-heading" }));
    host.setAttribute("aria-labelledby", "ts-heading");
    host.appendChild(el("p", "A separate two-sided Lan–DeMets design (its own inputs, independent of the one-sided design above). Without a futility wedge its boundaries, inflation factor and expected sample size match rpact 5.0.0 and gsDesign 4.0.0 (19 designs, differences below 2e-6; power means rejection in the direction of the effect, as in both packages). The inner futility wedge and the re-estimation of two-look designs have no R counterpart and are checked by exact integration and simulation." + COMMON_NOTE, { "class": "foot" }));
    var alpha = K.field("Two-sided α (total)", "ts-alpha", "0.05"), power = K.field("Power", "ts-power", "0.9");
    var looks = K.field("Information fractions (list, last = 1)", "ts-t", "0.5, 1");
    var spend = K.field("Spending function (efficacy)", "ts-spend", "obf", { select: [["obf", "O'Brien–Fleming (Lan–DeMets)"], ["pocock", "Pocock (Lan–DeMets)"]] });
    var fut = K.field("Futility wedge", "ts-fut", "none", { select: [["none", "None (plain two-sided design)"], ["obf", "β-spending, O'Brien–Fleming type"], ["pocock", "β-spending, Pocock type"]] });
    var bind = K.field("Wedge", "ts-bind", "0", { select: [["0", "Non-binding"], ["1", "Binding"]] });
    var thetas = K.field("Drift E[Z] at full information (list; blank = design alternative)", "ts-theta", "");
    var ssr = K.field("Re-estimation (two looks only)", "ts-ssr", "off", { select: [["off", "Off"], ["chw", "Weighted (CHW) statistic"], ["naive", "Conventional statistic"]] });
    var low = K.field("Promising zone: lower conditional power", "ts-cplow", "0.36"), high = K.field("Promising zone: upper conditional power", "ts-cphigh", "0.8");
    var tgt = K.field("Target conditional power", "ts-target", "0.8"), fold = K.field("Cap: maximum total information / plan", "ts-fold", "2");
    var box = el("div", null, { "class": "row2" });
    [alpha, power, looks, spend, fut, bind, thetas, ssr, low, high, tgt, fold].forEach(function (f) { box.appendChild(f.label); }); host.appendChild(box);
    var go = el("button", "Compute two-sided design", { type: "button", id: "ts-run", "class": "primary" }), rb = el("button", "Download R script", { type: "button", id: "ts-r" });
    rb.disabled = true;
    var status = el("p", "", { id: "ts-status", "class": "summary", role: "status", "aria-live": "polite" }), out = el("div", null, { id: "ts-out" });
    [go, document.createTextNode(" "), rb, status, out].forEach(function (n) { host.appendChild(n); });
    var last = null;
    function clear(msg) { last = null; out.replaceChildren(); rb.disabled = true; status.textContent = msg || ""; }
    function sync() { bind.label.hidden = fut.input.value === "none"; var two = looks.input.value.split(/[\s,;]+/).filter(Boolean).length === 2; ssr.label.hidden = !two; [low, high, tgt, fold].forEach(function (f) { f.label.hidden = !two || ssr.input.value === "off"; }); }
    ["input", "change"].forEach(function (t) { box.addEventListener(t, function () { sync(); if (last) clear("Inputs changed: press the button."); }); }); sync();
    function rScript(L) {
      var d = L.d, plain = L.opts.futility === undefined;
      var s = ["# Two-sided group-sequential design (allmeta gsdesign page) -- R check with rpact and gsDesign", "library(rpact); library(gsDesign)",
        "t <- " + K.rvec(d.t), "alpha <- " + K.r17(d.alpha) + "  # total two-sided", "power <- " + K.r17(d.power)];
      if (plain) {
        s.push("gsd <- getDesignGroupSequential(kMax = " + d.t.length + ", informationRates = t, alpha = alpha, sided = 2, beta = 1 - power, typeOfDesign = \"" + (L.spendKey === "obf" ? "asOF" : "asP") + "\")",
          "ch <- getDesignCharacteristics(gsd)", "page_crit <- " + K.rvec(d.crit), "page_infl <- " + K.r17(d.inflation),
          "cat(\"critical values: max |page - rpact| =\", max(abs(page_crit - gsd$criticalValues)), \"\\n\")", "cat(\"inflation factor: page\", page_infl, \" rpact\", ch$inflationFactor, \"\\n\")",
          "cat(\"ASN (fixed-design units) H0: page\", " + K.r17(d.asnH0) + ", \" rpact\", ch$averageSampleNumber0, \"; H1: page\", " + K.r17(d.asnH1) + ", \" rpact\", ch$averageSampleNumber1, \"\\n\")");
      } else s.push("# The futility wedge has no counterpart in rpact or gsDesign (their test types are different designs): nothing to check in R for this design.", "# Efficacy bounds with a NON-binding wedge equal the plain design's: check those with the same call without the wedge.");
      return s.join("\n") + "\n";
    }
    go.addEventListener("click", function () {
      var o;
      try {
        var t = K.numList(looks.input.value, "Information fractions");
        o = { infoFracs: t, alpha: K.num(alpha.input.value, "α"), power: K.num(power.input.value, "Power"), spend: spend.input.value };
        if (!(o.alpha > 0 && o.alpha < 0.5)) throw new Error("α must be between 0 and 0.5.");
        if (!(o.power > 0.5 && o.power < 0.999)) throw new Error("Power must be between 0.5 and 0.999.");
        if (t.length < 2 || t.length > 10) throw new Error("Two to ten looks.");
        if (fut.input.value !== "none") o.futility = { spend: fut.input.value, binding: bind.input.value === "1" };
      } catch (e) { clear("Cannot compute: " + e.message); return; }
      // many looks with a binding wedge take seconds: say so before the page is busy
      if (!(o.futility && o.futility.binding && o.infoFracs.length > 4)) { finish(o); return; }
      clear("Computing. This can take several seconds."); go.disabled = true;
      setTimeout(function () { try { finish(o); } finally { go.disabled = false; } }, 30);
    });
    function finish(o) {
      var d, th, rule, t = o.infoFracs;
      try {
        d = T.design(o);
        th = thetas.input.value.trim() === "" ? [0, d.drift] : K.numList(thetas.input.value, "Drift list");
        if (th.length > 20) throw new Error("At most 20 drift values.");
        rule = null;
        if (t.length === 2 && ssr.input.value !== "off") {
          rule = { method: ssr.input.value, cpLow: K.num(low.input.value, "Lower conditional power"), cpHigh: K.num(high.input.value, "Upper conditional power"), targetCP: K.num(tgt.input.value, "Target conditional power"), maxFold: K.num(fold.input.value, "Cap") };
          if (!(rule.cpLow >= 0 && rule.cpHigh <= 1 && rule.cpLow < rule.cpHigh) || !(rule.targetCP > 0 && rule.targetCP < 1) || !(rule.maxFold >= 1)) throw new Error("Check the promising zone, target and cap.");
        }
      } catch (e) { clear("Cannot compute: " + e.message); return; }
      var brows = d.t.map(function (tk, k) { return [String(k + 1), K.fmt(tk, 3), K.fmt(d.crit[k], 4), K.fmt(d.futilityBounds ? d.futilityBounds[k] : 0, 4), K.fmt(d.cumAlphaSpent[k], 5)]; });
      var orows = th.map(function (x) {
        var op = T.operating(d.t, d.futilityBounds || d.t.map(function () { return 0; }), d.crit, x), up = op.rejectUpper.reduce(function (a, b) { return a + b; }, 0), dn = op.rejectLower.reduce(function (a, b) { return a + b; }, 0);
        var row = [K.fmt(x, 3), K.fmt(up, 5), K.fmt(up + dn, 5), K.fmt(d.t.reduce(function (a, tk, k) { return a + tk * op.stop[k]; }, 0), 4)];
        if (rule) { var ex = T.exactTwoLook(d, x, rule); row.push(K.fmt(ex.power, 5), K.fmt(ex.triggered, 4)); }
        return row;
      });
      var heads = ["Drift E[Z]", "P(reject, effect direction)", "P(reject, either direction)", "Expected information / plan"];
      if (rule) heads.push("Power with re-estimation (either direction)", "P(second stage enlarged)");
      last = { d: d, opts: o, spendKey: o.spend, th: th };
      out.replaceChildren(K.table("Design: critical |Z| and futility wedge (|Z| below the wedge stops for futility)", ["Look", "Info frac", "Critical |Z|", "Futility |Z|", "Cumulative α"], brows, { id: "ts-bounds" }),
        K.table("Operating characteristics by exact integration", heads, orows, { id: "ts-oc" }));
      status.textContent = "Inflation factor " + K.fmt(d.inflation, 4) + " × the fixed design; drift for the target power " + K.fmt(d.drift, 4) + "; type I error " + K.fmt(d.typeIError, 6) + "; expected information H0 " + K.fmt(d.asnH0, 4) + ", H1 " + K.fmt(d.asnH1, 4) + " (fixed-design units).";
      rb.disabled = false;
    }
    rb.addEventListener("click", function () { if (last) K.download("two-sided-design-check.R", rScript(last), "text/plain"); });
    global.__almTsLast = function () { return last; };
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
})(typeof window !== "undefined" ? window : globalThis);
