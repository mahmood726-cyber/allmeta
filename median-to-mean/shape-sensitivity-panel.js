// Panel wiring for shape-sensitivity.js (B8). Reads the page's current inputs, never changes the main estimates.
(function (root) {
  "use strict";
  function wire(doc) {
    var el = function (id) { return doc.getElementById(id); };
    var open = el("ss-open"); if (!open || !root.M2MShapeSens) return;
    var panel = el("ss-panel"), out = el("ss-status"), body = el("ss-body"), sum = el("ss-summary"), dl = el("ss-download"), last = null;
    open.addEventListener("click", function () { panel.hidden = !panel.hidden; open.setAttribute("aria-expanded", String(!panel.hidden)); });
    function current() {
      var sc = el("scenario").value, g = function (id) { return el(id).value.trim(); }, num = function (id) { var t = g(id); return t === "" ? NaN : Number(t); };
      var s = { n: num("n"), median: num("m") };
      if (sc === "C1" || sc === "C2") { s.min = num("a"); s.max = num("b"); }
      if (sc === "C1" || sc === "C3") { s.q1 = num("q1"); s.q3 = num("q3"); }
      return s;
    }
    function clear() { last = null; dl.disabled = true; body.textContent = ""; sum.textContent = ""; out.textContent = "Inputs changed. Press Run to update."; }
    ["scenario", "n", "a", "q1", "m", "q3", "b", "ss-b", "ss-alpha"].forEach(function (id) { var e = el(id); if (e) { e.addEventListener("input", clear); e.addEventListener("change", clear); } });
    function cell(tr, text, cls) { var td = doc.createElement("td"); td.textContent = text; if (cls) td.className = cls; tr.appendChild(td); }
    var f3 = function (v) { return isFinite(v) ? Number(v.toPrecision(4)).toString() : "no fit"; };
    el("ss-run").addEventListener("click", function () {
      last = null; dl.disabled = true; body.textContent = ""; sum.textContent = "";
      var B = Number(el("ss-b").value), alpha = Number(el("ss-alpha").value);
      out.textContent = "Running the bootstrap...";
      setTimeout(function () {
        try {
          var s = current(), r = root.M2MShapeSens.analyse(s, { B: B, alpha: alpha });
          r.rows.forEach(function (row) {
            var tr = doc.createElement("tr");
            cell(tr, row.family); cell(tr, row.ok ? f3(row.mean) : "no fit"); cell(tr, row.ok ? f3(row.sd) : "no fit"); cell(tr, row.ok && isFinite(row.sdLo) ? f3(row.sdLo) + " to " + f3(row.sdHi) : ""); cell(tr, row.ok ? f3(row.sse) : "");
            cell(tr, row.ok && isFinite(row.p) ? row.p.toFixed(3) : "");
            cell(tr, !row.ok ? "optimiser failed" : (row.p >= alpha ? "plausible" : "ruled out"), !row.ok ? "" : (row.p >= alpha ? "ok" : "bad"));
            body.appendChild(tr);
          });
          if (r.plausible.length) {
            sum.textContent = "SD across the " + r.plausible.length + " plausible shape(s) (" + r.plausible.join(", ") + "): " + f3(r.sdMin) + " to " + f3(r.sdMax) +
              " (a factor of " + r.sdRatio.toFixed(2) + "). With sampling noise added, the 95% band over those shapes is " + f3(r.bandLo) + " to " + f3(r.bandHi) + ". Mean: " + f3(r.meanMin) + " to " + f3(r.meanMax) + ". The best-fitting family (" + r.qeFamily + ") gives SD " + f3(r.qeSd) + "." +
              (r.sdRatio > 1.25 ? " The summary does not pin the SD down: use the whole range in a sensitivity analysis of the pooled result." : " The plausible shapes agree on the SD.");
          } else sum.textContent = "Every fitted shape was ruled out at the chosen level: none of these two-parameter families describes the summary.";
          out.textContent = "Seeded bootstrap (seed " + r.seed + ", " + r.B + " draws per family). A p-value is a screening aid: three quantiles cannot confirm a shape.";
          last = { method: "shape sensitivity (Kumaranathunga, De Livera & Prendergast 2026, arXiv 2606.17424, section 4.1)", input: s, result: r }; dl.disabled = false;
        } catch (e) { out.textContent = e.message; }
      }, 20);
    });
    dl.addEventListener("click", function () {
      if (!last) return;
      var url = URL.createObjectURL(new Blob([JSON.stringify(last, null, 2) + "\n"], { type: "application/json" }));
      var a = doc.createElement("a"); a.href = url; a.download = "median-to-mean-shape-sensitivity.json"; doc.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    });
  }
  if (root.document) wire(root.document);
})(typeof window !== "undefined" ? window : this);
