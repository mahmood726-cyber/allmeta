/* shared/parity-badge.js — one colour-coded "R parity" badge for every page that has an in-page R check.
 * It reads the verdict line the page's own r-check.js already writes ("MATCH n/n", "MISMATCH n/n agree",
 * "PARTIAL", "NOT CHECKED", "WebR failed") and shows it as a badge above the R-check panel, so a reader sees at once
 * whether this page's current numbers were compared with live R, and with what result. It never decides a verdict
 * itself: no verdict line, no green. "Not run in this session" is grey. A partial check is amber, not green.
 */
(function (global) {
  "use strict";
  // classify(text): text = the status line and/or R output of the check. Returns {state, label}.
  function classify(text) {
    var t = String(text || "");
    if (!t.trim()) return { state: "none", label: "R check: not run in this session" };
    if (/\bWebR failed|WebR error|did not load|Nothing to check/i.test(t) && !/\bMATCH\b|\bMISMATCH\b/.test(t))
      return { state: "error", label: "R check: could not run" };
    if (/R result discarded/i.test(t)) return { state: "none", label: "R check: analysis changed, run again" };
    // last verdict line wins (R output prints one at the end)
    var lines = t.split(/\r?\n/), verdict = "";
    // instructions ("... ends with MATCH n/n or MISMATCH.", shown after Download R script) mention the words but report nothing
    var HELP = /\bn\/n\b|\bMATCH\s+or\s+MISMATCH\b|\bor\s+MISMATCH\b/;
    for (var i = lines.length - 1; i >= 0; i--) { if (HELP.test(lines[i])) continue; if (/\b(MISMATCH|MATCH|NOT CHECKED|NO CHECKS)\b/.test(lines[i])) { verdict = lines[i]; break; } }
    if (!verdict) return { state: "none", label: "R check: not run in this session" };
    var m = /\b(\d+)\/(\d+)\b/.exec(verdict), counts = m ? m[1] + "/" + m[2] : "";
    if (/\bMISMATCH\b/.test(verdict)) return { state: "mismatch", label: "R check: MISMATCH" + (counts ? " " + counts + " agree" : "") };
    if (/NO CHECKS/.test(verdict)) return { state: "partial", label: "R check: nothing to compare" };
    if (/NOT CHECKED|PARTIAL|partial/i.test(verdict) || /NOT CHECKED|PARTIAL/.test(t.split(/\r?\n/).slice(-6).join("\n")))
      return { state: "partial", label: "R check: partial" + (counts ? " " + counts : "") + " (some quantities not checked)" };
    if (/\bMATCH\b/.test(verdict)) {
      if (m && m[1] !== m[2]) return { state: "mismatch", label: "R check: " + counts + " agree" };
      return { state: "match", label: "R check: MATCH" + (counts ? " " + counts : "") };
    }
    return { state: "none", label: "R check: not run in this session" };
  }
  var COLOURS = { none: ["#4b5563", "#f3f4f6"], match: ["#14532d", "#dcfce7"], partial: ["#78350f", "#fef3c7"], mismatch: ["#7f1d1d", "#fee2e2"], error: ["#7f1d1d", "#fee2e2"] };
  var IDS = ["rcheck-status", "r-check-status", "rcheck-out", "r-check-out"];
  function attach() {
    if (typeof document === "undefined") return false;
    var anchor = null;
    for (var i = 0; i < IDS.length && !anchor; i++) anchor = document.getElementById(IDS[i]);
    if (!anchor) return false;
    // One badge per panel. A page may call attach() again on the same panel (for example after every completed check);
    // the badge already there follows the status line by itself, so a second one would only repeat it.
    for (var c = anchor.parentNode.firstChild; c; c = c.nextSibling) if (c.className === "alm-parity-badge") return true;
    var badge = document.createElement("div");
    badge.className = "alm-parity-badge"; badge.setAttribute("role", "status"); badge.setAttribute("aria-live", "polite");
    badge.style.cssText = "display:inline-block;margin:.4rem 0;padding:.2rem .6rem;border-radius:999px;border:1px solid;font:600 .85rem/1.4 system-ui,sans-serif";
    var host = anchor.parentNode; host.insertBefore(badge, host.firstChild);
    function read() {
      var text = "";
      IDS.forEach(function (id) { var e = document.getElementById(id); if (e && e.textContent) text += "\n" + e.textContent; });
      return text;
    }
    function render() {
      var c = classify(read()), col = COLOURS[c.state];
      badge.textContent = c.label; badge.dataset.state = c.state;
      badge.style.color = col[0]; badge.style.background = col[1]; badge.style.borderColor = col[0];
    }
    render();
    if (typeof MutationObserver !== "undefined") {
      var obs = new MutationObserver(render);
      IDS.forEach(function (id) { var e = document.getElementById(id); if (e) obs.observe(e, { childList: true, characterData: true, subtree: true }); });
    }
    return true;
  }
  var api = { classify: classify, attach: attach };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmParityBadge = api;
  if (typeof document !== "undefined") {
    var go = function () { try { if (typeof setTimeout === "function") setTimeout(attach, 0); else attach(); } catch (e) { /* a page harness without timers or a DOM: no badge */ } };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go); else go();
  }
})(typeof window !== "undefined" ? window : globalThis);
