/* Receiving end of AlmHandoff. A page includes
 *   <script src="../shared/handoff-load.js" data-page="hsroc" data-target="f-data" data-run="btn-run" data-set="f-cov=indep"></script>
 * and, only when opened with ?fromAnalyse=1 and fresh data waits in storage for that page, fills the data box, sets the listed
 * select values, presses Run and says so in a one-line note at the top of <main>. Without the parameter it does nothing. */
(function () {
  "use strict";
  var s = document.currentScript; if (!s || !window.AlmHandoff) return;
  if (!/[?&]fromAnalyse=1(&|$)/.test(String(window.location && window.location.search))) return;
  var page = s.getAttribute("data-page"), tid = s.getAttribute("data-target"), run = s.getAttribute("data-run"), set = s.getAttribute("data-set");
  function apply() {
    var o = window.AlmHandoff.take(page); if (!o) return;
    var ta = document.getElementById(tid); if (!ta) return;
    ta.value = o.text;
    if (set) set.split(",").forEach(function (kv) { var p = kv.split("="), el = document.getElementById(p[0]); if (el) { el.value = p[1]; el.dispatchEvent(new Event("change", { bubbles: true })); } });
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    var b = run && document.getElementById(run); if (b) b.click();
    var note = document.createElement("p"); note.id = "handoff-note"; note.setAttribute("role", "status");
    note.style.cssText = "margin:.5rem 1rem;padding:.4rem .6rem;border:1px solid #888;font-size:.9rem";
    note.textContent = "Loaded " + o.rows + " row(s) from " + o.from + "." + (o.note ? " " + o.note : "");
    var host = document.querySelector("main") || document.body; host.insertBefore(note, host.firstChild);
  }
  if (typeof setTimeout === "function" && document.readyState !== "complete") window.addEventListener("load", function () { setTimeout(apply, 0); });
  else if (typeof setTimeout === "function") setTimeout(apply, 0);
})();
