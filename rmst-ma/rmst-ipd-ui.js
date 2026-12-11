/* rmst-ma/rmst-ipd-ui.js -- "From IPD" panel: per-study RMST at tau from IPD (rmst-ipd.js), shown as a table
 * (RMST per arm, difference, ratio, log-rank, Cox HR with Efron ties), then written into the Studies box
 * ("label, RMST difference, SE") so the existing pooling runs unchanged. Studies that cannot be analysed at
 * this tau are named and left out of the Studies box (never silently); when none can be, rows the panel wrote
 * earlier (for another tau) are removed from the Studies box, so they are never pooled as if current. */
(function () {
  "use strict";
  function fmt(x, d) { return (typeof x === "number" && isFinite(x)) ? x.toFixed(d == null ? 3 : d) : "—"; }
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;"); }
  var last = null;
  window.__almRmstIpdLast = function () { return last; };
  function go() {
    var E = window.AlmRmstIpd, out = document.getElementById("ipd-out");
    last = null;
    var tauTxt = document.getElementById("ipd-tau").value.trim();
    var tau = /^(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(tauTxt) ? Number(tauTxt) : NaN;
    if (!(tau > 0)) {
      out.textContent = "Enter τ, a positive number in the same time units as the IPD.";
      var old = document.getElementById("f-data");
      if (E.isIpdRows(old.value)) {   // rows of the previous τ: not left there to be pooled
        old.value = ""; old.dispatchEvent(new Event("input"));
        out.textContent += " The rows written into Studies for the previous τ were removed.";
      }
      return;
    }
    var res = E.analyse(document.getElementById("ipd-data").value, tau, 0.05);
    var ok = res.studies.filter(function (s) { return !s.error; });
    var bad = res.studies.filter(function (s) { return s.error; });
    var noSe = ok.filter(function (s) { return !E.writable(s); });
    var nWrite = ok.length - noSe.length;
    var rej = res.rejected.filter(function (r) { return !r.header; });
    var hdr = res.rejected.filter(function (r) { return r.header; });
    var h = [];
    h.push("<p id='ipd-counts'>" + res.counts.used + " subject row(s) used; " + res.counts.notUsed + " row(s) not used" + (hdr.length ? "; 1 header line" : "") + ".</p>");
    hdr.forEach(function (r) { h.push("<div class='ipd-header'" + (r.ambiguous ? " style='color:#9a3b1b'" : "") + ">Line " + r.line + " " + esc(r.reason) + ": <code>" + esc(r.text) + "</code></div>"); });
    if (rej.length) h.push("<div id='ipd-rejected' style='color:#9a3b1b'>" + rej.length + " row(s) not used: <ul>" + rej.map(function (r) { return "<li>line " + r.line + " (<code>" + esc(r.text) + "</code>): " + esc(r.reason) + "</li>"; }).join("") + "</ul></div>");
    if (bad.length) h.push("<div style='color:#9a3b1b'>Not analysed at τ = " + esc(tau) + ": <ul>" + bad.map(function (s) { return "<li>" + esc(s.label) + ": " + esc(s.error) + "</li>"; }).join("") + "</ul></div>");
    if (noSe.length) h.push("<div id='ipd-nose' style='color:#9a3b1b'>Not written into Studies: <ul>" + noSe.map(function (s) { return "<li>" + esc(s.label) + ": " + esc(s.diff.reason) + "</li>"; }).join("") + "</ul></div>");
    if (ok.length) {
      h.push("<table><thead><tr><th>Study</th><th>n</th><th>RMST arm 1</th><th>RMST arm 0</th><th>Diff [95% CI]</th><th>Ratio [95% CI]</th><th>Log-rank χ²</th><th>Cox HR (Efron) [95% CI]</th></tr></thead><tbody>"
        + ok.map(function (s) {
          return "<tr><td>" + esc(s.label) + "</td><td>" + s.n + "</td><td>" + fmt(s.arm1.rmst) + " (" + fmt(s.arm1.se) + ")</td><td>" + fmt(s.arm0.rmst) + " (" + fmt(s.arm0.se) + ")</td>"
            + "<td>" + fmt(s.diff.est) + " [" + fmt(s.diff.lo) + ", " + fmt(s.diff.hi) + "]</td><td>" + fmt(s.ratio.est) + " [" + fmt(s.ratio.lo) + ", " + fmt(s.ratio.hi) + "]</td>"
            + "<td>" + (isFinite(s.logrank.chisq) ? fmt(s.logrank.chisq, 2) + " (p " + fmt(s.logrank.p, 4) + ")" : "not estimable: " + esc(s.logrank.reason || "undefined")) + "</td><td>" + (s.cox.ok ? fmt(s.cox.hr) + " [" + fmt(s.cox.lo) + ", " + fmt(s.cox.hi) + "]" : "not estimable: " + esc(s.cox.reason)) + "</td></tr>";
        }).join("") + "</tbody></table>");
      h.push("<p>RMST = area under the Kaplan–Meier curve on [0, τ] with survRM2's variance; ratio CI on the log scale; Cox SE from the observed information (survival::coxph, ties = \"efron\").</p>");
    } else if (!bad.length) h.push("<p>No IPD rows found.</p>");
    // Studies box. With at least one usable study it is replaced by this tau's rows (refused studies named in
    // comment lines). With none, rows this panel wrote earlier (another tau or other IPD) are removed, so the
    // pooling never runs on a previous tau's differences; data the panel did not write is left alone.
    var box = document.getElementById("f-data"), note;
    if (nWrite) {
      box.value = E.toStudyRows(res, tau); box.dispatchEvent(new Event("input"));
      note = nWrite + " stud" + (nWrite === 1 ? "y" : "ies") + " at τ = " + esc(tau) + " written into Studies above" + (bad.length + noSe.length ? "; the " + (bad.length + noSe.length) + " not analysed are named there as comments and left out of the pooling." : ".");
    } else if (E.isIpdRows(box.value)) {
      box.value = E.toStudyRows(res, tau); box.dispatchEvent(new Event("input"));
      note = "No study could be analysed at τ = " + esc(tau) + ": the RMST differences written into Studies earlier were removed, so nothing from a previous τ is pooled.";
    } else if (res.studies.length) note = "No study could be analysed at τ = " + esc(tau) + ": Studies was not changed.";
    if (note) h.push("<p id='ipd-studies-note'" + (nWrite ? "" : " style='color:#9a3b1b'") + ">" + note + "</p>");
    out.innerHTML = h.join("");
    last = { tau: tau, studies: res.studies, rejected: res.rejected };
  }
  function rdy(f) { document.readyState !== "loading" ? f() : document.addEventListener("DOMContentLoaded", f); }
  // Editing the IPD or tau withdraws the shown per-study table (it no longer describes the inputs); the Studies
  // box keeps what was written into it, which the main analysis owns.
  function withdraw() {
    if (!last) return;
    last = null;
    document.getElementById("ipd-out").textContent = "IPD or τ changed: press Compute per-study RMST again.";
  }
  rdy(function () {
    var b = document.getElementById("ipd-run"); if (!b || !window.AlmRmstIpd) return;
    b.addEventListener("click", go);
    ["ipd-data", "ipd-tau"].forEach(function (id) { var e = document.getElementById(id); if (e) { e.addEventListener("input", withdraw); e.addEventListener("change", withdraw); } });
  });
})();
