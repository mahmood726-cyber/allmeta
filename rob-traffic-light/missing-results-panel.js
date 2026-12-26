/* Missing-results panel for the traffic-light page. Engine: shared/orb-selection.js. What-if answers only: nothing on
 * the page is changed. */
(function () {
  "use strict";
  var host = document.getElementById("orb-panel"), S = window.OrbSelection;
  if (!host || !S) return;
  // Topiramate add-on for epilepsy, seizure freedom (log risk ratios): validation/b12-orb-missing/reference.json
  var REP = "Elterman 1999, 0.78624, 0.83868, 86\nGuberman 2002, 0.98956, 0.76373, 263\nKorean 1999, 1.88940, 1.05841, 177\nSharief 1996, 1.65111, 1.52205, 47";
  var UN = "Ben-Menachem 1996, 56\nFaught 1996, 181\nPrivitera 1996, 190\nRosenfeld 1996, 209\nYen 2000, 46\nColes 1999, 103";
  host.innerHTML =
    '<h2>What could the missing results do?</h2>' +
    '<p class="hint">For risk of bias due to missing evidence: list the studies that reported this outcome and those that did it but did not report it. The page works out how far the pooled effect could move if results were left out because of their p-value.</p>' +
    '<label for="orb-rep"><span class="lbl">Reported, one per line: label, effect, standard error, participants (log scale for ratios)</span><textarea id="orb-rep" spellcheck="false"></textarea></label>' +
    '<label for="orb-un"><span class="lbl">Not reported, one per line: label, participants</span><textarea id="orb-un" spellcheck="false"></textarea></label>' +
    '<label for="orb-dir"><span class="lbl">Benefit is</span><select id="orb-dir"><option value="positive">an effect above zero</option><option value="negative">an effect below zero</option></select></label>' +
    '<div class="actions"><button type="button" id="orb-example">Fill the epilepsy example</button></div>' +
    '<div id="orb-out" role="status" aria-live="polite"></div>' +
    '<details id="orb-r" hidden><summary>Check in R (base R only)</summary><pre style="overflow-x:auto;max-width:100%" tabindex="0" aria-label="R script"></pre></details>';
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function numeric(s) { return s === undefined || s === "" ? NaN : Number(s); }
  function cells(id) { return $(id).value.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(function (s) { return s && s[0] !== "#"; }).map(function (s) { return s.split(/\s*,\s*/); }); }
  var timer = 0;

  function render() {
    var out = $("orb-out"), rbox = $("orb-r"), rep = cells("orb-rep"), un = cells("orb-un");
    rbox.hidden = true;
    if (!rep.length && !un.length) { out.innerHTML = '<p class="hint">Enter both lists to see the result.</p>'; return; }
    try {
      if (rep.length + un.length > 60) throw new RangeError("this panel handles up to 60 studies");
      var o = { reported: rep.map(function (c) { return { y: numeric(c[1]), se: numeric(c[2]), n: numeric(c[3]) }; }), unreported: un.map(function (c) { return numeric(c[1]); }), benefit: $("orb-dir").value };
      var a = S.analyse(o), n = a.changes, was = a.rows[0].excludesNull;
      out.innerHTML = "<p>" + un.length + " of " + (rep.length + un.length) + " studies, holding " + Math.round(100 * a.missingShare) + "% of participants, did not report this outcome.</p>" +
        '<div style="overflow-x:auto"><table><caption class="lbl">Pooled effect under each assumption about reporting</caption><thead><tr><th scope="col">Assumption</th><th scope="col">Effect (95% CI)</th></tr></thead><tbody>' +
        a.rows.map(function (r) { return '<tr><th scope="row" style="font-weight:400;text-align:left">' + S.LABEL[r.key] + "</th><td>" + r.mu.toFixed(3) + " (" + r.lo.toFixed(3) + " to " + r.hi.toFixed(3) + ")</td></tr>"; }).join("") + "</tbody></table></div>" +
        "<p><strong>" + (n ? "The interval " + (was ? "no longer excludes" : "starts to exclude") + " no difference under " + n + " of 3 selection assumptions." : "The conclusion holds under all 3 selection assumptions.") + "</strong> Prompt for your judgement on missing evidence; nothing is rated for you.</p>" +
        '<p class="hint">These are what-if answers. If the results were left out for reasons unrelated to their p-value, the adjusted rows go too far. Be careful with few studies.</p>';
      rbox.querySelector("pre").textContent = S.rScript(o);
      rbox.hidden = false;
    } catch (e) { out.innerHTML = '<p class="hint">Cannot calculate: ' + esc(e.message) + ".</p>"; }
  }
  function soon() { clearTimeout(timer); timer = setTimeout(render, 250); }
  ["orb-rep", "orb-un", "orb-dir"].forEach(function (id) { $(id).addEventListener("input", soon); });
  $("orb-example").addEventListener("click", function () { $("orb-rep").value = REP; $("orb-un").value = UN; $("orb-dir").value = "positive"; render(); });
  render();
})();
