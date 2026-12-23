/* threshold-panel.js: the "Threshold analysis" panel of the nma page. Engine: threshold.js (AlmNmaThresh).
 * The panel mounts itself right after <main> and keeps its own data box. */
(function () {
  "use strict";
  if (typeof document === "undefined" || !document.querySelector) return;
  function mount() {
    var T = window.AlmNmaThresh, main = document.querySelector("main");
    if (!T || !main || !main.parentNode || document.getElementById("alm-nmathresh")) return;

    function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
    function fmt(x, d) {
      if (x === null || x === undefined || (typeof x === "number" && isNaN(x))) return "–";
      if (!isFinite(x)) return x > 0 ? "∞" : "−∞";
      var a = Math.abs(x), s = (a !== 0 && (a < 1e-4 || a >= 1e6)) ? x.toExponential(3) : x.toFixed(d === undefined ? 3 : d);
      return s.replace("-", "−");
    }
    function cell(key, value, text, cls) { return "<td" + (cls ? ' class="' + cls + '"' : "") + ' data-key="' + key + '" data-value="' + esc(value === null || value === undefined ? "" : value) + '">' + text + "</td>"; }
    var examples = T.EXAMPLES || {}, exNames = Object.keys(examples);

    var sec = document.createElement("section");
    sec.id = "alm-nmathresh";
    sec.className = "panel";
    sec.setAttribute("data-alm-noautosave", "");
    sec.setAttribute("aria-labelledby", "thr-title");
    sec.innerHTML =
      '<style>#alm-nmathresh{min-width:0;max-width:100%;box-sizing:border-box}#alm-nmathresh select,#alm-nmathresh label,#alm-nmathresh textarea,#alm-nmathresh input{max-width:100%;box-sizing:border-box}#alm-nmathresh label{min-width:0}#alm-nmathresh p,#alm-nmathresh .hint,#alm-nmathresh li{overflow-wrap:anywhere}#alm-nmathresh textarea{width:100%}#alm-nmathresh td.thr-warn{font-weight:600}#alm-nmathresh table{border-collapse:collapse}#alm-nmathresh th,#alm-nmathresh td{padding:0.2rem 0.5rem;text-align:left;vertical-align:top}</style>' +
      '<h2 id="thr-title">Threshold analysis: how robust is the recommended treatment?</h2>' +
      '<p>For each study result, how far could it move, through bias or chance, before a different treatment comes out best? A result with thresholds inside its own 95% interval deserves a close look; one with distant thresholds cannot change the recommendation. Method of Phillippo and colleagues (2018, 2019), as the R package <code>nmathresh</code> (<code>nma_thresh</code>), applied to a network meta-analysis of the study contrasts.</p>' +
      (exNames.length ? '<label class="hint">Example <select id="thr-example">' + exNames.map(function (n) { return '<option value="' + esc(n) + '">' + esc(examples[n].title) + "</option>"; }).join("") + "</select></label>" : "") +
      '<label><span class="lbl">A heading line <code>study,treat1,treat2,TE,seTE</code> (<code>studlab</code> also accepted), then one comparison per line; TE is the effect of treat1 minus treat2</span>' +
        '<textarea id="thr-data" spellcheck="false" rows="9" aria-describedby="thr-data-hint"></textarea>' +
        '<span class="hint" id="thr-data-hint">A study with three or more arms needs every comparison between its arms. The five columns may come in any order; no other columns. Values separated by comma, semicolon or tab; decimal point, not comma.</span>' +
      "</label>" +
      '<div style="display:flex;gap:0.4rem 1rem;align-items:center;margin-top:0.5rem;flex-wrap:wrap">' +
        '<label class="hint">Best treatment has the <select id="thr-opt"><option value="max">largest effect</option><option value="min">smallest effect</option></select></label>' +
        '<label class="hint">Control / reference <select id="thr-reference" aria-describedby="thr-reference-hint"><option value="">Select a reference</option></select></label>' +
        '<span class="hint" id="thr-reference-hint">Required for a positive smallest difference used as part of the decision. Otherwise, leaving this blank uses the first treatment alphabetically for reporting effects.</span>' +
        '<label class="hint">Examine the treatment ranked <input id="thr-rank" type="number" min="1" step="1" value="1" style="width:4.5em"></label>' +
        '<label class="hint">τ² (0 = common effect) <input id="thr-tau2" type="number" min="0" step="any" value="0" style="width:7em"></label>' +
        '<label class="hint">Smallest difference that matters <input id="thr-mcid" type="number" min="0" step="any" value="0" style="width:6em"></label>' +
        '<label class="hint">used as <select id="thr-mcidtype"><option value="decision">part of the decision (any treatment within it of the best, and that far from the reference)</option><option value="change">an extra margin a new best treatment must win by (at ranks above 1 this is a heuristic that can differ from R)</option></select></label>' +
      "</div>" +
      '<div style="display:flex;gap:0.5rem;align-items:center;margin-top:0.5rem;flex-wrap:wrap">' +
        '<button type="button" id="thr-run" class="primary">Find the thresholds</button>' +
        '<button type="button" id="thr-csv" class="ghost" disabled>Download CSV</button>' +
        '<span id="thr-status" role="status" aria-live="polite" class="hint"></span>' +
      "</div>" +
      '<div id="thr-notice" role="alert"></div>' +
      '<div id="thr-out" hidden>' +
        '<p id="thr-summary"></p>' +
        '<div id="thr-plot" tabindex="0" role="region" aria-label="Plot of study results and their invariant intervals" style="overflow-x:auto"></div>' +
        '<div id="thr-table" tabindex="0" role="region" aria-label="Thresholds for every study result" style="overflow-x:auto;max-height:28rem;overflow-y:auto"></div>' +
        '<ul id="thr-notes" class="hint"></ul>' +
        '<details><summary>Treatment effects of the network</summary><div id="thr-est" tabindex="0" role="region" aria-label="Treatment effects" style="overflow-x:auto"></div></details>' +
        '<details><summary>R package comparison (thresholds may differ)</summary><p>Fitted effects are reproduced. MCID decision thresholds and repaired rank boundaries can differ from nmathresh; see the limitations in the code below.</p><pre id="thr-rcode" tabindex="0" style="overflow-x:auto;white-space:pre"></pre></details>' +
      "</div>" +
      '<p class="hint">Network estimates and thresholds with the smallest difference at 0 are checked against nmathresh and netmeta in R (other rules are not): see <code>validate/README-threshold.md</code>.</p>';
    // After <main>, not inside it: the page's own results panel is sticky in <main> and slides over a full-width row
    // placed below it (it covered the rare-events panel's buttons in the phone-width test). Outside the grid the
    // panel is an ordinary block with the same side margins.
    sec.style.margin = "0 clamp(1rem, 3vw, 3rem) 1.5rem";
    main.parentNode.insertBefore(sec, main.nextSibling);

    function $(id) { return document.getElementById(id); }
    var last = null;
    function exampleText(name) {
      var e = examples[name];
      if (!e) return "";
      return ["studlab; treat1; treat2; TE; seTE"].concat(e.study.map(function (s, i) { return [s, e.t1[i], e.t2[i], e.te[i], e.se[i]].join("; "); })).join("\n");
    }
    function clearOut(msg) { last = null; $("thr-out").hidden = true; $("thr-csv").disabled = true; $("thr-status").textContent = msg || ""; }
    function notice(html) { $("thr-notice").innerHTML = html ? '<div class="note">' + html + "</div>" : ""; }
    function names(a) { return a === null ? "–" : a.length ? a.map(esc).join(" + ") : "none"; }

    function plot(res) {
      var pts = res.points, n = pts.length, rowH = 20, top = 26, left = 190, right = 20, W = 760, H = top + n * rowH + 34;
      var lo = Infinity, hi = -Infinity;
      pts.forEach(function (p) { lo = Math.min(lo, p.ciLo); hi = Math.max(hi, p.ciHi); });
      var span = hi - lo || 1, cap = 1.5 * span;
      pts.forEach(function (p) { if (isFinite(p.invLo) && p.invLo > lo - cap) lo = Math.min(lo, p.invLo); if (isFinite(p.invHi) && p.invHi < hi + cap) hi = Math.max(hi, p.invHi); });
      var pad = 0.04 * (hi - lo); lo -= pad; hi += pad;
      var x = function (v) { return left + (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * (W - left - right); };
      var s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="Each study result with its 95% interval (line) and the range it can move in without changing the recommendation (band)" style="max-width:none;font:12px system-ui,sans-serif">';
      s += '<rect width="' + W + '" height="' + H + '" fill="#fff"/>';
      s += '<text x="' + left + '" y="14" fill="#333">band: no change of recommendation · line: 95% interval · ◆ thresholds inside the interval</text>';
      if (lo < 0 && hi > 0) s += '<line x1="' + x(0) + '" x2="' + x(0) + '" y1="' + top + '" y2="' + (top + n * rowH) + '" stroke="#999" stroke-dasharray="3 3"/>';
      pts.forEach(function (p, i) {
        var y = top + i * rowH + rowH / 2, a = isFinite(p.invLo) ? p.invLo : lo, b = isFinite(p.invHi) ? p.invHi : hi;
        s += '<text x="4" y="' + (y + 4) + '" fill="#111">' + esc((p.study + ": " + p.k + " v " + p.b).slice(0, 30)) + "</text>";
        s += '<rect x="' + x(a) + '" y="' + (y - 7) + '" width="' + Math.max(1, x(b) - x(a)) + '" height="14" fill="' + (p.sensitive ? "#f4c7a1" : "#bcd9f2") + '"/>';
        s += '<line x1="' + x(p.ciLo) + '" x2="' + x(p.ciHi) + '" y1="' + y + '" y2="' + y + '" stroke="#111" stroke-width="1.5"/>';
        s += p.sensitive ? '<path d="M' + x(p.y) + " " + (y - 5) + "l5 5l-5 5l-5 -5z" + '" fill="#a33"/>' : '<circle cx="' + x(p.y) + '" cy="' + y + '" r="3.2" fill="#111"/>';
      });
      var ax = top + n * rowH + 4;
      s += '<line x1="' + left + '" x2="' + (W - right) + '" y1="' + ax + '" y2="' + ax + '" stroke="#333"/>';
      for (var t = 0; t <= 4; t++) { var v = lo + (hi - lo) * t / 4; s += '<line x1="' + x(v) + '" x2="' + x(v) + '" y1="' + ax + '" y2="' + (ax + 4) + '" stroke="#333"/><text x="' + x(v) + '" y="' + (ax + 17) + '" text-anchor="middle" fill="#333">' + fmt(v, 2) + "</text>"; }
      return s + "</svg>";
    }

    function run() {
      notice("");
      var parsed = T.parse($("thr-data").value);
      if (parsed.error) { clearOut(""); notice(esc(parsed.error)); return; }
      var rej = parsed.rejected.length ? "<strong>" + parsed.rejected.length + " line" + (parsed.rejected.length === 1 ? "" : "s") + " left out:</strong> " +
        parsed.rejected.slice(0, 5).map(function (r) { return "line " + r.line + " (" + esc(r.reason) + ")"; }).join("; ") + (parsed.rejected.length > 5 ? "; …" : "") : "";
      if (!parsed.rows.length) { clearOut(""); notice("No comparisons could be read. " + rej); return; }
      if (parsed.rejected.length) { clearOut(""); notice(rej + "<br>Nothing is calculated while lines are left out: a network with a missing comparison would give other thresholds."); return; }
      var tau2 = Number($("thr-tau2").value), mcid = Number($("thr-mcid").value), rank = Number($("thr-rank").value);
      if ($("thr-tau2").value.trim() === "" || isNaN(tau2) || tau2 < 0) { clearOut(""); notice("τ² must be 0 or above."); return; }
      if ($("thr-mcid").value.trim() === "" || isNaN(mcid) || mcid < 0) { clearOut(""); notice("The smallest difference that matters must be 0 or above."); return; }
      if (!(rank >= 1) || rank !== Math.round(rank)) { clearOut(""); notice("The rank must be a whole number from 1."); return; }
      var reference = $("thr-reference").value;
      if (mcid > 0 && $("thr-mcidtype").value === "decision" && !reference) { clearOut(""); notice("Select a control / reference treatment for the MCID decision rule."); return; }
      var res;
      try { res = T.analyse(parsed.rows, { reference: reference, tau2: tau2, optMax: $("thr-opt").value === "max", trtRank: rank, mcid: mcid, mcidType: $("thr-mcidtype").value }); }
      catch (e) {
        clearOut("");
        var msg = e.userMessage || ("Could not compute: " + e.message);
        msg = msg.replace("trt.rank should be between 1 and K (number of trts).", "The rank cannot be above the number of treatments.")
                 .replace("Can't use mcid decision rule and trt.rank at the same time.", "With the smallest difference used as part of the decision, only the best treatment (rank 1) can be examined.");
        notice(esc(msg)); return;
      }
      last = res;
      if (parsed.notes && parsed.notes.length) notice(esc(parsed.notes[0]));   // which way the pasted estimates were read
      var nSens = res.points.filter(function (p) { return p.sensitive; }).length, decision = res.mcid > 0 && res.mcidType === "decision";
      var what = decision ? "Treatments recommended now" : res.trtRank > 1 ? "Treatment ranked " + res.trtRank + " now" : "Recommended treatment now";
      $("thr-summary").innerHTML = what + ': <strong data-key="kstar" data-value="' + esc(res.kstar.join("|")) + '">' + (res.kstar.length ? res.kstar.map(esc).join(", ") : "none") + "</strong> (" +
        res.fit.K + " treatments, " + res.points.length + " study results" + (res.tau2 > 0 ? ", τ² = " + fmt(res.tau2, 4) : ", common effect") + "). " +
        '<span data-key="nsens" data-value="' + nSens + '">' + (nSens ? nSens + " result" + (nSens === 1 ? " has" : "s have") + " a threshold inside the 95% interval: sampling error alone could change the recommendation there."
          : "No result has a threshold inside its 95% interval.") + "</span>";
      $("thr-plot").innerHTML = plot(res);
      var h = '<table><thead><tr><th scope="col">Study</th><th scope="col">Comparison</th><th scope="col">Effect (95% CI)</th><th scope="col">Can fall by</th><th scope="col">then</th><th scope="col">Can rise by</th><th scope="col">then</th><th scope="col">No change between</th></tr></thead><tbody>';
      res.points.forEach(function (p, i) {
        h += "<tr><th scope=\"row\">" + esc(p.study) + "</th><td>" + esc(p.k) + " v " + esc(p.b) + "</td>" +
          cell("p." + i + ".y", p.y, fmt(p.y) + " (" + fmt(p.ciLo) + " to " + fmt(p.ciHi) + ")") +
          cell("p." + i + ".lo", p.lo, isFinite(p.lo) ? fmt(-p.lo) : "any amount", p.lo > p.ciLo - p.y ? "thr-warn" : "") + cell("p." + i + ".lonew", p.loNewKstar === null ? "" : p.loNewKstar.join("|"), names(p.loNewKstar)) +
          cell("p." + i + ".hi", p.hi, isFinite(p.hi) ? fmt(p.hi) : "any amount", p.hi < p.ciHi - p.y ? "thr-warn" : "") + cell("p." + i + ".hinew", p.hiNewKstar === null ? "" : p.hiNewKstar.join("|"), names(p.hiNewKstar)) +
          "<td>" + fmt(p.invLo) + " and " + fmt(p.invHi) + "</td></tr>";
      });
      $("thr-table").innerHTML = h + "</tbody></table>";
      var notes = ["\"then\" names the treatment" + (decision ? "s recommended" : " taking that place") + " once the result has moved past the threshold. Bold amounts lie inside the 95% interval of the result."];
      if (res.tau2 > 0) notes.push("τ² is treated as known: it is added to every variance (and half of it to the covariances inside a multi-arm study).");
      if (res.thresh.undefinedCells) notes.push("Two treatments are estimated exactly equal and some results cannot separate them; these give no threshold here. R stops with an error on such data.");
      notes.push("A threshold says how far one result must move with all others fixed; it does not say that such a bias is likely.");
      $("thr-notes").innerHTML = notes.map(function (n) { return "<li>" + n + "</li>"; }).join("");
      var e = '<table><thead><tr><th scope="col">Treatment</th><th scope="col">Effect against ' + esc(res.fit.treatments[0]) + '</th><th scope="col">SE</th></tr></thead><tbody>';
      res.estimates.forEach(function (x, i) { e += "<tr><th scope=\"row\">" + esc(x.treatment) + "</th>" + cell("d." + i, x.d, fmt(x.d, 4)) + cell("dse." + i, x.se, i ? fmt(x.se, 4) : "–") + "</tr>"; });
      $("thr-est").innerHTML = e + "</tbody></table>";
      $("thr-rcode").textContent = T.rCode(res);
      $("thr-out").hidden = false;
      $("thr-csv").disabled = false;
      $("thr-status").textContent = "Thresholds for " + res.points.length + " study results.";
    }

    function stale() { if (last) clearOut("Inputs changed: press the button to calculate again."); }
    function references() {
      var select = $("thr-reference"), previous = select.value, names = [];
      T.parse($("thr-data").value).rows.forEach(function (r) {
        [r.t1, r.t2].forEach(function (t) { if (names.indexOf(t) < 0) names.push(t); });
      });
      names.sort();
      select.innerHTML = '<option value="">Select a reference</option>' + names.map(function (t) {
        return '<option value="' + esc(t) + '">' + esc(t) + '</option>';
      }).join("");
      select.value = names.indexOf(previous) >= 0 ? previous : "";
    }
    $("thr-run").addEventListener("click", run);
    ["thr-opt", "thr-mcidtype", "thr-reference"].forEach(function (id) { $(id).addEventListener("change", stale); });
    ["thr-rank", "thr-tau2", "thr-mcid"].forEach(function (id) { $(id).addEventListener("input", stale); });
    $("thr-data").addEventListener("input", function () { references(); stale(); });
    if ($("thr-example")) $("thr-example").addEventListener("change", function () {
      var e = examples[this.value];
      $("thr-data").value = exampleText(this.value);
      if (e) $("thr-opt").value = e.optMax ? "max" : "min";
      $("thr-reference").value = ""; references();
      stale(); notice("");
    });
    $("thr-csv").addEventListener("click", function () {
      if (!last) return;
      var blob = new Blob([T.csv(last)], { type: "text/csv" }), a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "nma-thresholds.csv";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    });
    if (exNames.length) { $("thr-data").value = exampleText(exNames[0]); $("thr-opt").value = examples[exNames[0]].optMax ? "max" : "min"; }
    references();
    window._almNmaThresh = function () { return last; };
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
})();
