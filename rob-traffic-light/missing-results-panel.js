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
    '<details id="orb-sens" hidden><summary>How much does the choice of assumption matter?</summary>' +
    '<label for="orb-scale"><span class="lbl">Show effects</span><select id="orb-scale"><option value="raw">as entered</option><option value="exp">as ratios (effects were entered as logs)</option></select></label>' +
    '<p class="hint" id="orb-sens-status" role="status"></p><div id="orb-sens-out"></div></details>' +
    '<details id="orb-r" hidden><summary>Check in R (base R only)</summary><pre style="overflow-x:auto;max-width:100%" tabindex="0" aria-label="R script"></pre></details>';
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function numeric(s) { return s === undefined || s === "" ? NaN : Number(s); }
  function cells(id) { return $(id).value.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(function (s) { return s && s[0] !== "#"; }).map(function (s) { return s.split(/\s*,\s*/); }); }
  var timer = 0, input = null, run = 0, sens = null; // run: a newer run number stops an older one

  function stopSens() { run++; sens = null; $("orb-sens-out").textContent = ""; $("orb-sens-status").textContent = ""; }
  function startSens() {
    stopSens();
    if (!input || !$("orb-sens").open) return;
    var mine = run, p = S.steps(input), i = 0;
    (function next() {
      if (mine !== run) return;
      try { p.jobs[i++](); } catch (e) { $("orb-sens-status").textContent = "Cannot calculate: " + e.message + "."; return; }
      if (i < p.jobs.length) { $("orb-sens-status").textContent = "Working: " + i + " of " + p.jobs.length; setTimeout(next, 0); return; }
      $("orb-sens-status").textContent = ""; sens = p.out; drawSens();
    })();
  }
  function show(r) {
    var ratio = $("orb-scale").value === "exp", f = function (v) {
      if (!ratio) return v.toFixed(3);
      v = Math.exp(v); return v < 0.1 || v >= 1000 ? v.toPrecision(2) : v.toFixed(2);
    };
    var text = f(r.mu) + " (" + f(r.lo) + " to " + f(r.hi) + ")";
    return r.changed ? "<strong>" + text + " *</strong>" : text;
  }
  function drawSens() {
    if (!sens) return;
    var a = sens, c = S.tally(a), n = c.changed;
    var th = function (x) { return '<th scope="row" style="font-weight:400;text-align:left">' + x + "</th>"; };
    var table = function (cap, head, body) {
      return '<div style="overflow-x:auto" tabindex="0" role="region" aria-label="' + cap + '"><table><caption class="lbl" style="text-align:left">' + cap + "</caption><thead><tr>" +
        head.map(function (h) { return '<th scope="col">' + h + "</th>"; }).join("") + "</tr></thead><tbody>" + body + "</tbody></table></div>";
    };
    var list = function (rows, key) { return rows.map(function (r) { return "<tr>" + th(key + " = " + r[key]) + "<td>" + show(r) + "</td></tr>"; }).join(""); };
    var grid = [0, 1, 2, 3].map(function (b) {
      return "<tr>" + th("beta = " + b) + a.D.filter(function (r) { return r.beta === b; }).map(function (r) { return "<td>" + show(r) + "</td>"; }).join("") + "</tr>";
    }).join("");
    $("orb-sens-out").innerHTML =
      "<p>Reported studies only: " + show(a.naive) + ", which " + (a.naive.excludesNull ? "excludes" : "does not exclude") + " no difference. <strong>" +
      (n ? "That changes in " + n + " of " + c.tried + " settings tried (marked *)." : "That holds in all " + c.tried + " settings tried.") + "</strong></p>" +
      table("Non-significant results sometimes reported (w_B)", ["Setting", "Effect (95% CI)"], list(a.B, "beta")) +
      '<p class="hint">Larger beta: weaker results are hidden more often. Zero is left out because then every result would be reported.</p>' +
      table("Some significant results also hidden (w_C)", ["Setting", "Effect (95% CI)"], list(a.C, "gamma")) +
      '<p class="hint">Smaller gamma: more significant results are hidden too. At zero, reporting no longer depends on p and nothing is adjusted.</p>' +
      table("Both at once (w_D, half reported at p = 0.05)", ["Setting", "gamma = 0", "gamma = 1", "gamma = 2", "gamma = 3"], grid) +
      '<p class="hint">The beta = 0 row gives the same answers as the table above it, so it is not counted again.</p>' +
      table("The two w_D settings in the paper's example", ["Setting", "Effect (95% CI)"],
        a.paper.map(function (r) { return "<tr>" + th("beta = " + r.beta + ", gamma = " + r.gamma) + "<td>" + show(r) + "</td></tr>"; }).join("")) +
      '<p class="hint">Which setting is right cannot be tested from the data. The count above is not a probability: read the spread, and do not pick the setting you prefer. Beta and gamma run up to 3 as in the paper. ' +
      'Method: Saracini and Held, Stat Med 2025, <a href="https://doi.org/10.1002/sim.70238">doi:10.1002/sim.70238</a>.</p>';
  }

  function render() {
    var out = $("orb-out"), rbox = $("orb-r"), rep = cells("orb-rep"), un = cells("orb-un");
    rbox.hidden = true; $("orb-sens").hidden = true; input = null; stopSens();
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
      rbox.hidden = false; $("orb-sens").hidden = false; input = o; startSens();
    } catch (e) { out.innerHTML = '<p class="hint">Cannot calculate: ' + esc(e.message) + ".</p>"; }
  }
  function soon() { stopSens(); clearTimeout(timer); timer = setTimeout(render, 250); }
  ["orb-rep", "orb-un", "orb-dir"].forEach(function (id) { $(id).addEventListener("input", soon); });
  $("orb-example").addEventListener("click", function () { $("orb-rep").value = REP; $("orb-un").value = UN; $("orb-dir").value = "positive"; $("orb-scale").value = "exp"; clearTimeout(timer); render(); });
  $("orb-sens").addEventListener("toggle", function () { if ($("orb-sens").open && !sens) startSens(); });
  $("orb-scale").addEventListener("change", drawSens);
  render();
})();
