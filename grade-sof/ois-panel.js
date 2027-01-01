/* OIS (imprecision) panel for the GRADE SoF page. Engine: grade-ois.js. Prompts only: it never changes a rating. */
(function () {
  "use strict";
  var host = document.getElementById("ois-panel"), G = window.GradeOIS;
  if (!host || !G) return;
  function field(id, label, attrs) {
    return '<label id="' + id + '-wrap" for="' + id + '"><span class="lbl">' + label + '</span><input id="' + id + '" type="number" ' + attrs + '></label>';
  }
  host.innerHTML =
    '<h2>Imprecision: optimal information size (OIS)</h2>' +
    '<p class="hint" style="margin-top:0">Is the evidence as large as one adequately powered trial? Compare the OIS with GRADE guidance 34&rsquo;s CI-ratio shortcut (above 3 for a risk ratio, 2.5 for an odds ratio). These are prompts for judgement, not automatic ratings. First judge the CI against your important-effect threshold. See <a href="https://doi.org/10.1016/j.jclinepi.2022.07.014">GRADE guidance 34</a>.</p>' +
    '<p class="hint">Assumes an independent two-arm trial with equal allocation, a two-sided test and a planned risk reduction. Continuous OIS uses a normal approximation. CI-width comparisons assume a 95% log-scale Wald interval at the planned event risks; other interval methods or event risks can disagree. Inputs here are temporary and do not update the wizard or its saved outcomes.</p>' +
    '<label for="ois-row"><span class="lbl">Copy participants and CI from an outcome</span><select id="ois-row"><option value="">Enter by hand</option></select></label>' +
    '<label for="ois-type"><span class="lbl">Effect type</span><select id="ois-type"><option value="RR">Risk ratio</option><option value="OR">Odds ratio</option><option value="SMD">Continuous (standardised)</option></select></label>' +
    '<div class="row-2">' + field("ois-p0", "Baseline risk (%)", 'min="0" max="100" step="any"') + field("ois-rrr", "Relative risk reduction (%)", 'min="0" max="100" step="any" value="25"') + '</div>' +
    '<div class="row-2">' + field("ois-d", "Effect to detect (SD)", 'step="any" value="0.2"') + field("ois-n", "Participants in total", 'min="1" step="1"') + '</div>' +
    '<div class="row-2">' + field("ois-lo", "95% CI low", 'step="any"') + field("ois-hi", "95% CI high", 'step="any"') + '</div>' +
    '<div class="row-2">' + field("ois-alpha", "Two-sided alpha", 'min="0" max="1" step="any" value="0.05"') + field("ois-power", "Power (%)", 'min="50" max="100" step="any" value="80"') + '</div>' +
    '<div id="ois-out" role="status" aria-live="polite"></div>' +
    '<details id="ois-r" hidden><summary>Check in R (base R only)</summary><pre style="overflow-x:auto;max-width:100%" tabindex="0" aria-label="R script"></pre></details>';

  function $(id) { return document.getElementById(id); }
  function num(id) { var v = $(id).value.trim(); return v === "" ? NaN : Number(v); }
  function pct(x) { return x > 10 ? "over 1,000%" : Math.round(100 * x).toLocaleString("en-US") + "%"; }
  function show(html) { $("ois-out").innerHTML = html; }
  var TEXT = {
    "met": "OIS met. No sample-size reason to rate down; judge imprecision from the CI and your threshold.",
    "below-ois": "OIS not met. Consider rating down one level for imprecision.",
    "far-below-ois": "Under half the OIS, and the CI-ratio shortcut fires. Consider rating down two levels for imprecision.",
    "far-below-ois-shortcut-silent": "Under half the OIS, although the CI-ratio shortcut does not fire. GRADE guidance 34 suggests one level here; for a continuous outcome this far below the OIS it would suggest two. Say which you chose and why.",
    "spread-not-size": "OIS met, but the CI is wider than the planning assumptions predict. Check event risks, allocation, interval method, few studies and between-study spread. Meeting the planned OIS does not establish adequate precision or identify the cause of a wide CI; consider overlap with inconsistency when judging downgrades."
  };

  function render() {
    var type = $("ois-type").value, cont = type === "SMD", r = $("ois-r");
    ["ois-p0", "ois-rrr", "ois-lo", "ois-hi"].forEach(function (id) { $(id + "-wrap").style.display = cont ? "none" : ""; });
    $("ois-d-wrap").style.display = cont ? "" : "none"; // not [hidden]: the page sets label { display: block }
    r.hidden = true;
    var needed = cont ? ["ois-n"] : ["ois-p0", "ois-n", "ois-lo", "ois-hi"];
    if (needed.some(function (id) { return isNaN(num(id)); })) { show('<p class="hint">Fill in the fields above to see the OIS.</p>'); return; }
    var o = { type: type, p0: num("ois-p0") / 100, rrr: num("ois-rrr") / 100, alpha: num("ois-alpha"), power: num("ois-power") / 100, N: num("ois-n"), lo: num("ois-lo"), hi: num("ois-hi") };
    try {
      if (cont) {
        var c = G.oisContinuous({ d: num("ois-d"), alpha: o.alpha, power: o.power }), f = o.N / c.total;
        if (!(o.N > 0) || !isFinite(o.N)) throw new RangeError("participants must be a positive number");
        show("<p>OIS: <strong>" + c.total.toLocaleString("en-US") + "</strong> participants. You have " + o.N.toLocaleString("en-US") + ", <strong>" + pct(f) + " of the OIS</strong>.</p><p><strong>Prompt for your judgement:</strong> " +
          (f >= 1 ? TEXT.met : f >= 0.5 ? TEXT["below-ois"] : f >= 0.3 ? "Between 30% and 50% of the OIS, the range where GRADE guidance 34 leaves two levels to your judgement." : "Under 30% of the OIS. Consider rating down two levels for imprecision.") + "</p>");
        return;
      }
      var a = G.assess(o);
      show("<p>OIS: <strong>" + a.ois.total.toLocaleString("en-US") + "</strong> participants (about " + a.ois.events.toLocaleString("en-US") + " events). You have " + o.N.toLocaleString("en-US") + ", <strong>" + pct(a.sizeFraction) + " of the OIS</strong>.</p>" +
        "<p>Under the planning and Wald assumptions, the CI width corresponds to " + pct(a.widthFraction) + " of the information of a trial at the OIS.</p>" +
        "<p>CI ratio " + a.ratio.toFixed(2) + ": the " + a.cut + " shortcut " + (a.shortcut ? "fires" : "does not fire") + ". For your baseline risk, one trial at the OIS would give about " + a.ratioAtOIS.toFixed(2) + ", and at half the OIS about " + a.ratioAtHalfOIS.toFixed(2) + ".</p>" +
        "<p><strong>Prompt for your judgement:</strong> " + TEXT[a.state] + "</p>");
      r.querySelector("pre").textContent = G.rScript(o);
      r.hidden = false;
    } catch (e) {
      show('<p class="hint">Cannot calculate: ' + String(e.message).replace(/&/g, "&amp;").replace(/</g, "&lt;") + ".</p>");
    }
  }

  function rows() { return Array.prototype.slice.call(document.querySelectorAll("#outcomes-wrap .outcome-row")); }
  function val(row, f) { var e = row.querySelector('[data-field="' + f + '"]'); return e ? e.value.trim() : ""; }
  function listRows() {
    var s = $("ois-row"), keep = s.value;
    s.length = 1;
    rows().forEach(function (r, i) { s.add(new Option(val(r, "outcome") || "Outcome " + (i + 1), String(i))); });
    if (keep !== "" && Number(keep) < s.length - 1) s.value = keep;
  }
  $("ois-row").addEventListener("focus", listRows);
  $("ois-row").addEventListener("change", function () {
    var r = rows()[Number(this.value)];
    if (this.value === "" || !r) return;
    var t = val(r, "effectType").toUpperCase();
    if (t !== "RR" && t !== "OR" && t !== "SMD") {
      show('<p class="hint">This outcome&rsquo;s effect type is not a risk ratio, odds ratio or standardised mean difference, so nothing was copied.</p>');
      $("ois-r").hidden = true;
      return;
    }
    $("ois-type").value = t;
    var participants = val(r, "participants");
    $("ois-n").value = /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?:[ \u00a0\u2009\u202f]\d{3})+)$/.test(participants) ? participants.replace(/[,\s]/g, "") : "";
    ["ciLo", "ciHi"].forEach(function (key, i) {
      var value = val(r, key);
      $(i === 0 ? "ois-lo" : "ois-hi").value = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(value) && isFinite(Number(value)) ? value : "";
    });
    render();
  });
  host.addEventListener("input", function (e) { if (e.target.id !== "ois-row") render(); });
  var wrap = $("outcomes-wrap");
  if (wrap) new MutationObserver(listRows).observe(wrap, { childList: true }); // never observe this panel: listRows edits it
  listRows();
  render();
})();
