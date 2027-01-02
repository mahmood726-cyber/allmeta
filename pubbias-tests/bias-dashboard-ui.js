/* At-a-glance panel for the publication-bias page: reads the results the page has already computed (window._almLastPubbias) and the
 * page's own engines, adds PET/PEESE and the unadjusted random-effects estimate, and renders AlmBiasDashboard.build(). No new test is
 * invented here. Re-renders whenever the results table changes. */
(function () {
  "use strict";
  var host = document.getElementById("alm-glance"); if (!host || !window.AlmBiasDashboard) return;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  // Magnitude of the entered effects/SEs, set in inputs(): below 1e-12 of it a value is numerical residue.
  var mag = 1;
  function f(x, d) {
    if (!Number.isFinite(x)) return "NA";
    d = d === undefined ? 3 : d;
    var s = x.toFixed(d);
    if (+s !== 0) return s;
    // rounds to zero: residue prints as an unsigned zero, a genuinely non-zero value with 2 significant figures
    return (x === 0 || Math.abs(x) < 1e-12 * mag) ? (0).toFixed(d) : x.toPrecision(2);
  }
  function inputs(res) {
    var rows = res.studies, binary = res.format === "binary", E = window.__almPubBiasEngine, P = window.AlmPubbiasPlus, C = window.AlmMaCore;
    var u = null;
    mag = rows.reduce(function (m, r) { return Math.max(m, Math.abs(r.te), Math.abs(r.se)); }, 0) || 1;
    try { var fit = C.pool(rows.map(function (r) { return r.te; }), rows.map(function (r) { return r.se * r.se; }), { method: "REML" }); u = { est: fit.mu, lo: fit.ciLo, hi: fit.ciHi }; } catch (e) {}
    var pet = null, peese = null, cond = null;
    try { var p = P.pet(rows), q = P.peese(rows); if (p.status === "ok") pet = { est: p.values.est, p: p.values.p }; if (q.status === "ok") peese = { est: q.values.est, p: q.values.p };
      var c = P.conditional(p, q); if (c.status === "ok") cond = { choice: c.values.branch, est: c.values.est }; } catch (e) {}
    var has = function (x) { return x !== null && x !== undefined && Number.isFinite(x); };
    return { k: res.k, binary: binary,
      egger: has(res.egger_p) ? { p: res.egger_p, stat: res.egger_b0 } : null,
      peters: has(res.peters_p) ? { p: res.peters_p, stat: res.peters_t } : null,
      begg: has(res.begg_p) ? { p: res.begg_p, stat: res.begg_tau } : null,
      thompson: has(res.thompson_p) ? { p: res.thompson_p, stat: res.thompson_z } : null,
      sel: has(res.sel_LRTp) ? { p: res.sel_LRTp, mu: res.sel_mu } : null,
      unadjusted: u, trimfill: has(res.tf_est) ? { k0: res.tf_k0, est: res.tf_est } : null, pet: pet, peese: peese, conditional: cond };
  }
  var last = null;
  function render() {
    var res = window._almLastPubbias && window._almLastPubbias();
    var key = res ? JSON.stringify([res.k, res.egger_p, res.begg_p, res.thompson_p, res.sel_LRTp, res.tf_est, res.peters_p, res.studies && res.studies.length]) : "";
    if (key === last) return; last = key;
    host.textContent = ""; if (!res) { host.hidden = true; return; } host.hidden = false;
    var d = window.AlmBiasDashboard.build(inputs(res));
    var h = el("h2", null, "At a glance: do the methods agree?"); h.id = "glance-title"; host.setAttribute("aria-labelledby", "glance-title"); host.appendChild(h);
    var p = el("p", null, d.headline); p.id = "glance-headline"; p.setAttribute("role", "status"); p.dataset.state = d.state; host.appendChild(p);
    var tw = el("div"); tw.style.cssText = "overflow-x:auto;max-width:100%"; var tb = el("table"), th = el("tr");
    ["Asymmetry test", "p", "Verdict at 0.05", "Direction"].forEach(function (x) { th.appendChild(el("th", null, x)); }); tb.appendChild(th);
    d.tests.forEach(function (t) { var tr = el("tr"); tr.dataset.test = t.id; tr.appendChild(el("td", null, t.name)); tr.appendChild(el("td", null, t.p === null ? "NA" : f(t.p)));
      var v = el("td"); v.appendChild(el("span", "chip " + (t.flag === null ? "" : t.flag ? "bad" : "ok"), t.flag === null ? "not computed" : t.flag ? "flags" : "does not flag")); tr.appendChild(v); tr.appendChild(el("td", null, t.direction)); tb.appendChild(tr); });
    tw.appendChild(tb); host.appendChild(tw);
    host.appendChild(el("h3", null, "Adjusted estimates (not tests, never counted)"));
    var t2w = el("div"); t2w.style.cssText = "overflow-x:auto;max-width:100%"; var t2 = el("table"), h2 = el("tr");
    ["Method", "Estimate", "Change from unadjusted", "Note"].forEach(function (x) { h2.appendChild(el("th", null, x)); }); t2.appendChild(h2);
    if (d.unadjusted) { var r0 = el("tr"); r0.appendChild(el("td", null, "Unadjusted random effects (REML)")); r0.appendChild(el("td", null, f(d.unadjusted.est))); r0.appendChild(el("td", null, "")); r0.appendChild(el("td", null, "95% CI " + f(d.unadjusted.lo) + " to " + f(d.unadjusted.hi) + " (Wald)")); t2.appendChild(r0); }
    d.adjustments.forEach(function (a) { var tr = el("tr"); tr.dataset.adj = a.id; tr.appendChild(el("td", null, a.name)); tr.appendChild(el("td", null, f(a.est))); tr.appendChild(el("td", null, a.delta === null ? "" : (a.delta >= 0 ? "+" : "") + f(a.delta))); tr.appendChild(el("td", null, a.note)); t2.appendChild(tr); });
    t2w.appendChild(t2); host.appendChild(t2w);
    var rule = el("p", "hint", "Rule: " + d.rule); rule.id = "glance-rule"; host.appendChild(rule);
    d.notes.forEach(function (n) { host.appendChild(el("p", "hint", n)); });
    var holder = el("div"); holder.id = "glance-rcheck-mount"; host.appendChild(holder);
    if (window.AlmPageRCheck && window.AlmGlanceRCheck) window.AlmPageRCheck.attach({ mount: "#glance-rcheck-mount", prefix: "glance-rcheck", filename: "pubbias-dashboard-r-check.R",
      hint: "Runs the numbers above (unadjusted estimate, asymmetry p-values, trim-and-fill, PET, PEESE and the PET-PEESE branch) in R with metafor on the same effect sizes and compares them.",
      getState: function () { var r = window._almLastPubbias && window._almLastPubbias(); return r ? { res: r, dash: window.__almGlance() } : null; }, buildScript: window.AlmGlanceRCheck.buildScript });
    host.dispatchEvent(new CustomEvent("alm-glance-rendered", { bubbles: true }));
  }
  if (typeof MutationObserver !== "undefined") {
    var body = document.getElementById("body");
    if (body) new MutationObserver(render).observe(body, { childList: true, subtree: true });
  }
  render();
  window.__almGlance = function () { var res = window._almLastPubbias && window._almLastPubbias(); return res ? window.AlmBiasDashboard.build(inputs(res)) : null; };
})();
