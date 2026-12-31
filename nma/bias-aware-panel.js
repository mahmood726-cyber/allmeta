/* nma/bias-aware-panel.js -- bias sensitivity (bias-aware meta-analysis, Zou & Ding, arXiv:2610.32183) for the network on this page.
 *
 * What it shows: for every treatment contrast, the largest bias (the user's own assumption) under which the usual fixed-effect
 * result is still significant; the 95% interval that stays valid when each study may be off by up to b; a model check that
 * asks how much bias the data themselves call for; and a global test. It is a SENSITIVITY analysis: the bias bound b is not
 * estimated, the user chooses it. The "optimistic" interval (at the smallest bias the data allow) is picked after looking at the
 * data and is NOT a valid confidence interval; it is labelled so on the page.
 * Two modes: the whole network (Theorems 4, 5 and 6) or the direct evidence of each comparison on its own (Theorems 1 and 2).
 * Independent two-arm comparisons only: if the network has a multi-arm trial the network mode is refused, with one plain sentence.
 * Engine: shared/bias-aware-ma.js (checked in validation/bias-aware-ma/). Uses the data of the page; changes nothing above.
 * No R package for this method was found when it was written, so there is no netmeta-style parity claim here.
 */
(function (global) {
  "use strict";
  function mount() {
    var K = global.AlmPanelKit, B = global.AlmBiasAwareMA, host = global.document && document.getElementById("alm-bama");
    if (!host || host.__almReady || !K || !B || typeof host.replaceChildren !== "function" || typeof document.createTextNode !== "function") return;  // needs a real DOM (offline stub harnesses skip it)
    host.__almReady = true;
    var el = K.el;
    host.appendChild(el("h2", "Bias sensitivity (bias-aware)", { id: "bm-title" }));
    host.appendChild(el("p", "This is a sensitivity analysis, not a correction. The bias limit b is your assumption: nothing here estimates how biased the studies really are. Every study may be off by at most b × √J × the pooled standard error (the same limit for each study, in the direction worst for you); when the studies are of similar size that is about b of a typical study's own standard errors. For each contrast the table gives the largest b at which the usual fixed-effect result is still significant (the maximum bias for significance), and the 95% interval that remains valid at the b you choose (Zou and Ding 2026, arXiv:2610.32183). The model check asks how much bias the data themselves call for; the interval at that smallest compatible bias is optimistic and is NOT a valid confidence interval. Independent two-arm comparisons only.", { "class": "note" }));
    var mode = K.field("View", "bm-mode", "network", { select: [["network", "Whole network: every contrast"], ["pairwise", "Direct evidence of each comparison on its own"]] });
    var run = el("button", "Run bias sensitivity", { type: "button", id: "bm-run", "class": "secondary" });
    var bar = el("div", null, { "class": "actions", style: "flex-wrap:wrap;gap:.6rem;align-items:flex-end" });
    [mode.label, run].forEach(function (n) { bar.appendChild(n); });
    var slider = el("input", null, { id: "bm-b", type: "range", min: "0", max: "1", step: "0.01", value: "0", "aria-label": "Bias level b" });
    var bnum = K.field("Bias level b", "bm-bnum", "0", { attrs: { inputmode: "decimal" } });
    var slWrap = el("div", null, { "class": "actions", style: "flex-wrap:wrap;gap:.6rem;align-items:center", id: "bm-slider-wrap" });
    var slLabel = el("label", null, { "for": "bm-b" }); slLabel.appendChild(el("span", "Bias level b: "));
    [slLabel, slider, bnum.label].forEach(function (n) { slWrap.appendChild(n); });
    slWrap.style.display = "none";
    var status = el("p", "Not calculated.", { id: "bm-status", role: "status", "aria-live": "polite", "class": "note" }), out = el("div", null, { id: "bm-out" });
    [bar, status, slWrap, out].forEach(function (n) { host.appendChild(n); });
    var last = null, stamp = "";
    var f = function (id) { var e = document.getElementById(id); return e ? e.value : ""; };
    function fingerprint() { return [f("f-data"), f("f-ref"), f("f-tau"), f("f-ci"), mode.input.value].join("\u0001"); }
    function stale() { if (last && fingerprint() !== stamp) { clear(); return true; } return false; }
    function clear(msg) { last = null; out.replaceChildren(); slWrap.style.display = "none"; status.textContent = msg || "Inputs changed. Run again."; }
    function pv(x) { return x == null || !isFinite(x) ? "NA" : x < 1e-4 ? x.toExponential(2) : x.toFixed(4); }
    function ci(lo, hi) { return K.fmt(lo, 3) + " to " + K.fmt(hi, 3); }
    function est(e, lo, hi) { return K.fmt(e, 3) + " (" + ci(lo, hi) + ")"; }
    function bfmt(x) { return x == null ? "not available" : x === Infinity ? "no finite value" : K.fmt(x, 3); }

    // The page's own rows, as bias-aware engine input: y = treatment2 - treatment1 (the page's direction), names in the page's order.
    function readPage() {
      if (typeof global.__almNmaCompute !== "function") throw new Error("the page's analysis is not available.");
      var base = global.__almNmaCompute(f("f-data"), f("f-ref"), { tau: f("f-tau") || "DL", randomCi: f("f-ci") || "classic" });
      if (!base || !base.rows || !base.rows.length) throw new Error((base && base.error) || "the page has no usable data.");
      var names = base.treatments.slice(), idx = Object.create(null); names.forEach(function (t, i) { idx[t] = i; });
      var rows = base.rows.map(function (r) { return { study: String(r.study), t1: idx[r.t1], t2: idx[r.t2], y: r.est, se: r.se }; });
      return { names: names, rows: rows };
    }
    function multiArm(rows) {
      var seen = Object.create(null), dup = [];
      rows.forEach(function (r) { if (seen[r.study] === 1) dup.push(r.study); seen[r.study] = (seen[r.study] || 0) + 1; });
      return dup.filter(function (s, i) { return dup.indexOf(s) === i; });
    }

    function computeNetwork(pg) {
      var dup = multiArm(pg.rows);
      if (dup.length) throw new Error("This network has multi-arm trials (" + dup.slice(0, 6).join(", ") + (dup.length > 6 ? ", and " + (dup.length - 6) + " more" : "") + "), and bias-aware analysis here needs independent two-arm comparisons, so nothing was calculated and nothing was approximated; enter each trial as one comparison or remove the multi-arm trials to run it.");
      if (pg.rows.length > 60) throw new Error("This network has " + pg.rows.length + " comparisons. Above 60 the calculation would freeze the page, so it is not run here; use the pairwise view or fewer comparisons.");
      var res = B.bamaNetwork(pg.rows.map(function (r) { return { t1: r.t1, t2: r.t2, y: r.y, se: r.se }; }), pg.names.length, {});
      var bTop = 0;
      res.contrasts.forEach(function (c) { var m = c.maxBiasForSignificance.exact; if (isFinite(m) && m > bTop) bTop = m; });
      return { mode: "network", names: pg.names, res: res, bTop: bTop };
    }
    function computePairwise(pg) {
      var K2 = pg.names.length, items = [], skipped = 0;
      for (var i = 0; i < K2; i++) for (var j = i + 1; j < K2; j++) {
        var y = [], se = [];
        pg.rows.forEach(function (r) {
          if (r.t1 === i && r.t2 === j) { y.push(r.y); se.push(r.se); } else if (r.t1 === j && r.t2 === i) { y.push(-r.y); se.push(r.se); }
        });
        if (y.length >= 2) items.push({ i: i, j: j, label: pg.names[j] + " vs " + pg.names[i], res: B.bamaPairwise(y, se, {}) });
        else if (y.length === 1) skipped++;
      }
      if (!items.length) throw new Error("No comparison has two or more direct studies, so there is nothing to check for bias.");
      var bTop = 0;
      items.forEach(function (it) { var m = it.res.maxBiasForSignificance.exact; if (isFinite(m) && m > bTop) bTop = m; });
      return { mode: "pairwise", names: pg.names, items: items, skipped: skipped, bTop: bTop };
    }

    function render() {
      if (!last) return;
      var b = last.b, parts = [], fine = [];
      if (last.mode === "network") {
        var r = last.res, nm = last.names, rowsT = [], flags = 0;
        r.contrasts.forEach(function (c) {
          var at = c.ciAt(b), mx = c.maxBiasForSignificance.exact, opt = c.optimistic, tag = "";
          if (c.nullResult === true && mx > 0) { tag = " (inconclusive*)"; flags++; }
          rowsT.push([nm[c.j] + " vs " + nm[c.i], est(c.estimate, c.ciFE.lo, c.ciFE.hi), K.fmt(c.kappa, 3),
            mx === 0 ? "0 (not significant even with no bias)" : K.fmt(mx, 3) + tag, ci(at.lo, at.hi), pv(at.p),
            opt ? ci(opt.lo, opt.hi) + " at b = " + K.fmt(opt.b, 3) : "not available"]);
        });
        parts.push(K.table("Treatment contrasts (second treatment minus first) at bias level b = " + K.fmt(b, 3),
          ["Contrast", "Estimate (95% CI), no bias", "Network factor (kappa)", "Maximum bias for significance", "Bias-aware 95% CI at b", "p at b", "Optimistic interval (not a valid CI)"], rowsT, { id: "bm-contrasts" }));
        var g = r.global;
        parts.push(K.table("Model check and global test at bias level b = " + K.fmt(b, 3), ["Test", "Statistic", "p with no bias", "p at b", "Bias level that matters"], [
          ["Model check (Cochran Q)", r.pQ ? K.fmt(r.Q, 3) + " on " + r.df + " df" : K.fmt(r.Q, 3) + " (no degrees of freedom)", r.pQ ? pv(r.pQ0) : "not available", r.pQ ? pv(r.pQ(b)) : "not available",
            r.pQ ? "minimum bias for compatibility " + bfmt(r.minBiasForCompatibility.exact) : "not available: no closed loop or repeated comparison, so the data cannot say anything about bias"],
          ["Global test (all treatments equal)", K.fmt(g.T, 3) + " on " + (r.K - 1) + " df", pv(g.pG0), pv(g.pG(b)), "maximum bias for significance " + bfmt(g.maxBiasForSignificance.exact)]], { id: "bm-global" }));
        if (flags) fine.push("* Inconclusive: the smallest bias the data are compatible with is at least the bias at which this contrast stops being significant, so no bias level keeps the model compatible with the data and the contrast significant.");
        if (!r.exactEnumeration) fine.push("This network has more than 22 comparisons, so the model check and the global test use the paper's conservative bound instead of exact enumeration of bias directions.");
      } else {
        var rowsP = [], flagsP = 0;
        last.items.forEach(function (it) {
          var x = it.res, at = x.ciAt(b), mx = x.maxBiasForSignificance.exact, tag = "";
          if (x.nullResult && mx > 0) { tag = " (inconclusive*)"; flagsP++; }
          rowsP.push([it.label, String(x.J), est(x.estimate, x.ciFE.lo, x.ciFE.hi), mx === 0 ? "0 (not significant even with no bias)" : K.fmt(mx, 3) + tag,
            bfmt(x.minBiasForCompatibility.exact), ci(x.optimistic.lo, x.optimistic.hi), ci(at.lo, at.hi), pv(at.p), pv(x.pQ(b))]);
        });
        parts.push(K.table("Direct evidence of each comparison (second treatment minus first) at bias level b = " + K.fmt(b, 3),
          ["Comparison", "Studies", "Estimate (95% CI), no bias", "Maximum bias for significance", "Minimum bias for compatibility", "Optimistic interval (not a valid CI)", "Bias-aware 95% CI at b", "p at b", "Model check p at b"], rowsP, { id: "bm-pairs" }));
        if (flagsP) fine.push("* Inconclusive: the smallest bias the data are compatible with is at least the bias at which this comparison stops being significant.");
        if (last.skipped) fine.push(last.skipped + " comparison" + (last.skipped === 1 ? " has" : "s have") + " a single direct study and " + (last.skipped === 1 ? "is" : "are") + " left out: one study cannot be checked against another.");
        if (last.items.some(function (it) { return !it.res.exactEnumeration; })) fine.push("A comparison with more than 40 studies uses the paper's conservative bound for the model check.");
        fine.push("Each comparison is analysed from its own direct studies only; indirect evidence is not used in this view.");
      }
      fine.forEach(function (t) { parts.push(el("p", t, { "class": "note" })); });
      out.replaceChildren.apply(out, parts);
    }
    function setB(v) {
      if (!last || stale()) return;
      last.b = Math.max(0, v);
      if (last.b > Number(slider.max)) slider.max = String(Math.ceil(last.b * 100) / 100);
      slider.value = String(Math.min(last.b, Number(slider.max)));
      bnum.input.value = String(Number(last.b.toFixed(4)));
      slider.setAttribute("aria-valuetext", "b = " + K.fmt(last.b, 3));
      render();
    }

    run.addEventListener("click", function () {
      clear("Calculating.");
      status.textContent = "Calculating.";
      var m = mode.input.value;
      setTimeout(function () {
        var pg, r;
        try { pg = readPage(); r = m === "pairwise" ? computePairwise(pg) : computeNetwork(pg); } catch (e) { status.textContent = "Bias sensitivity refused: " + (e.message || e); return; }
        last = r; last.b = 0; stamp = fingerprint();
        var top = Math.max(Math.ceil(r.bTop * 100) / 100, 0.5);
        slider.max = String(top);
        slWrap.style.display = "flex";
        status.textContent = "Calculated for " + (r.mode === "network" ? r.res.J + " comparisons among " + r.res.K + " treatments" : r.items.length + " comparison" + (r.items.length === 1 ? "" : "s") + " with direct evidence") + ". Move the slider to choose the bias level b (largest value: the biggest maximum bias for significance).";
        setB(Math.round(top * 50) / 100);
      }, 0);
    });
    slider.addEventListener("input", function () { setB(Number(slider.value)); });
    bnum.input.addEventListener("change", function () {
      var v; try { v = K.num(bnum.input.value, "Bias level b"); if (v < 0) throw new Error("Bias level b must be 0 or more."); } catch (e) { status.textContent = e.message; return; }
      if (last) status.textContent = "Calculated. Move the slider to choose the bias level b.";
      setB(v);
    });
    mode.input.addEventListener("change", function () { clear("View changed. Run again."); });
    ["input", "change"].forEach(function (t) { document.addEventListener(t, function (e) { if (e.target && /^f-/.test(e.target.id || "")) clear(); }, true); });
    // Reset, Load example, JSON and extraction imports assign the data without an input event: compare what was analysed with what is there now
    document.addEventListener("click", function () { setTimeout(stale, 0); setTimeout(stale, 300); }, true);
    global.__almBamaLast = function () { return last; };
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
})(typeof window !== "undefined" ? window : globalThis);
