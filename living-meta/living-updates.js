/* Living updates view for living-meta: replays dated studies through shared/living-anytime.js. */
(function () {
  "use strict";
  var LMA = window.LMA = window.LMA || {};
  // Tuberculosis vaccine (BCG) trials: log risk ratio and SE from metafor escalc(measure = "RR") on metadat dat.bcg.
  var BCG = [["Aronson", 1948], ["Ferguson & Simes", 1949], ["Rosenthal et al", 1960], ["Hart & Sutherland", 1977], ["Frimodt-Moller et al", 1973], ["Stein & Aronson", 1953], ["Vandiviere et al", 1973], ["TPT Madras", 1980], ["Coetzee & Berjak", 1968], ["Rosenthal et al", 1961], ["Comstock et al", 1974], ["Comstock & Webster", 1969], ["Comstock et al", 1976]];
  function example() {
    var d = LMA.VALIDATION_DATASETS.bcg;
    return "study, date, effect, se\n" + BCG.map(function (s, i) { return s[0] + ", " + s[1] + ", " + d.yi[i] + ", " + Number(Math.sqrt(d.vi[i]).toFixed(6)); }).join("\n");
  }
  var esc = function (s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
  var f3 = function (x) { return x.toFixed(3); };
  var iv = function (o) { return o ? f3(o.lo) + " to " + f3(o.hi) : "needs 2 studies"; };
  function el(id) { return document.getElementById(id); }
  function field(id, label, value, hint) {
    return '<div style="flex:1 1 200px;min-width:0"><label for="' + id + '" class="block text-sm font-medium text-gray-700 mb-1">' + label + '</label><input id="' + id + '" class="input" type="number" step="any" value="' + value + '" aria-describedby="' + id + '-hint"><p id="' + id + '-hint" class="text-xs text-gray-500">' + hint + "</p></div>";
  }

  LMA.renderLivingPage = function () {
    return '<div id="living-page"><h1 class="mb-4">Living updates</h1>' +
      '<p class="mb-4">Add studies as they appear. After each one you see the usual pooled interval and an <strong>anytime-valid</strong> interval that stays correct however often you update, and whatever makes you stop.</p>' +
      '<div class="card p-6 mb-6"><label for="living-data" class="block text-sm font-medium text-gray-700 mb-1">Studies: name, date, effect, standard error (one per line)</label>' +
      '<textarea id="living-data" class="input" rows="8" spellcheck="false" aria-describedby="living-data-hint">' + esc(example()) + "</textarea>" +
      '<p id="living-data-hint" class="text-xs text-gray-500 mb-4">Dates: 2021, 2021-03 or 2021-03-05. Use the log scale for ratios. The example is 13 tuberculosis vaccine trials (log risk ratio).</p>' +
      '<div style="display:flex;flex-wrap:wrap;gap:1rem" class="mb-4">' +
      field("living-tau", "Heterogeneity ceiling (tau)", "0.5", "The largest between-study SD you would accept. Fix it in the protocol, before looking at results.") +
      field("living-planned", "Planned number of studies", "10", "Only sets where the interval is tightest. It is not a stopping rule.") +
      field("living-null", "No-effect value", "0", "0 for differences and log ratios.") + "</div>" +
      '<button id="living-run" type="button" class="btn btn-primary">Replay updates</button></div>' +
      '<div id="living-error" role="alert"></div><div id="living-out"></div></div>';
  };

  function plot(r) {
    var n = r.looks.length, W = Math.max(340, 60 + n * 26), H = 260, all = [r.settings.nullValue];
    r.looks.forEach(function (l) { if (l.conv) all.push(l.conv.lo, l.conv.hi); if (l.k > 1 || n === 1) all.push(l.any.lo, l.any.hi); });
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), pad = (hi - lo) * 0.05 || 1; lo -= pad; hi += pad;
    var X = function (k) { return 50 + (k - 0.5) * (W - 60) / n; }, Y = function (v) { return 10 + (hi - Math.min(hi, Math.max(lo, v))) / (hi - lo) * (H - 40); }, g = "";
    for (var t = 0; t <= 4; t++) { var v = lo + (hi - lo) * t / 4; g += '<text x="44" y="' + (Y(v) + 4) + '" text-anchor="end" font-size="11" fill="#4b5563">' + v.toFixed(2) + "</text>"; }
    g += '<line x1="50" x2="' + (W - 10) + '" y1="' + Y(r.settings.nullValue) + '" y2="' + Y(r.settings.nullValue) + '" stroke="#111827" stroke-dasharray="3 3"/>';
    r.looks.forEach(function (l) {
      var x = X(l.k);
      g += '<line x1="' + (x + 4) + '" x2="' + (x + 4) + '" y1="' + Y(l.any.lo) + '" y2="' + Y(l.any.hi) + '" stroke="#1d4ed8" stroke-width="4"/>';
      if (l.conv) g += '<line x1="' + (x - 4) + '" x2="' + (x - 4) + '" y1="' + Y(l.conv.lo) + '" y2="' + Y(l.conv.hi) + '" stroke="#b45309" stroke-width="2"/>';
      g += '<text x="' + x + '" y="' + (H - 12) + '" text-anchor="middle" font-size="11" fill="#4b5563">' + l.k + "</text>";
    });
    return '<div style="overflow-x:auto" tabindex="0" role="region" aria-label="Intervals after each update"><svg viewBox="0 0 ' + W + " " + H + '" style="min-width:' + Math.min(W, 640) + 'px;width:100%;max-width:900px" role="img" aria-label="Conventional and anytime-valid intervals after each study">' + g + "</svg></div>" +
      '<p class="text-xs text-gray-500">Thin orange: conventional interval. Thick blue: anytime-valid interval. Dashed line: no effect. Numbers: studies so far.</p>';
  }

  function run() {
    var err = el("living-error"), out = el("living-out"); err.innerHTML = ""; out.innerHTML = "";
    var p = AlmLivingAnytime.parse(el("living-data").value), r, opts;
    var fail = function (list) { err.innerHTML = '<div class="alert alert-error p-4 mb-4"><strong>Please fix the input:</strong><br>' + list.map(esc).join("<br>") + "</div>"; };
    if (p.errors.length) return fail(p.errors);
    var val = function (id) { var s = el(id).value.trim(); return s === "" ? NaN : Number(s); };
    opts = { tauCeiling: val("living-tau"), plannedStudies: val("living-planned"), nullValue: val("living-null") };
    if (!isFinite(opts.nullValue)) return fail(["The no-effect value must be a number."]);
    try { r = AlmLivingAnytime.replay(p.rows, opts); } catch (e) { return fail([e.message]); }
    var at = r.anytimeAlertAt && r.looks[r.anytimeAlertAt - 1], rev = r.alerts.filter(function (a) { return a.rule === "conventional" && a.type === "reversed"; });
    var lead = at ? "<strong>Conclusion crossed</strong> at study " + at.k + " (" + esc(at.label) + ", " + esc(at.date) + "): the anytime-valid interval excluded no effect. The chance of this ever happening when there is no effect is at most 5%, however many updates you make." + (r.looks[r.looks.length - 1].any.reject ? "" : " <strong>The latest interval includes no effect again</strong>, so check whether the newer studies differ.")
      : "<strong>No conclusion has been crossed.</strong> The anytime-valid interval has included no effect at every update.";
    var first = r.conventionalAlertAt && r.looks[r.conventionalAlertAt - 1];
    var second = first ? "The usual interval first excluded no effect at study " + first.k + " (" + esc(first.date) + ")" + (rev.length ? " and later took that back (study " + rev[0].k + ")." : " and has not taken it back.") : "The usual interval never excluded no effect.";
    var conv = {}; r.alerts.forEach(function (a) { var t = a.rule === "anytime" ? "Conclusion crossed" : a.type === "crossed" ? "usual interval crosses" : "usual interval reverses"; conv[a.k] = (conv[a.k] ? conv[a.k] + "; " : "") + t; });
    out.innerHTML = '<div id="living-alert" role="status" class="alert ' + (at ? "alert-success" : "alert-info") + ' p-4 mb-4"><p>' + lead + "</p><p>" + second + "</p></div>" +
      r.warnings.map(function (w) { return '<div class="alert alert-warning p-4 mb-4">' + esc(w) + "</div>"; }).join("") +
      '<div class="card p-6 mb-6">' + plot(r) +
      '<div style="overflow-x:auto" tabindex="0" role="region" aria-label="Updates table"><table id="living-looks" class="table"><thead><tr><th scope="col">Studies</th><th scope="col">Date</th><th scope="col">Added</th><th scope="col">Usual 95% interval</th><th scope="col">Anytime-valid 95% interval</th><th scope="col">Alert</th></tr></thead><tbody>' +
      r.looks.map(function (l) { return "<tr><td>" + l.k + "</td><td>" + esc(l.date) + "</td><td>" + esc(l.label) + "</td><td>" + iv(l.conv) + "</td><td>" + iv(l.any) + "</td><td>" + (conv[l.k] || "") + "</td></tr>"; }).join("") + "</tbody></table></div>" +
      (r.tiedDates ? '<p class="text-xs text-gray-500">' + r.tiedDates + " studies share a date with the one before; they are taken in the order you typed them.</p>" : "") + "</div>" +
      '<div class="card p-6 mb-6"><h2 class="mb-2">How to use this</h2><ul style="padding-left:1.2rem;list-style:disc" class="text-sm">' +
      "<li>The usual interval is random-effects (REML). Tested again at every update, it is wrong more often than 5% of the time.</li>" +
      "<li>The anytime-valid interval is wrong at any update with probability at most 5%, if effects vary around their mean roughly normally with an SD no larger than your ceiling and study variances are taken as known. The price is a wider interval and later alerts.</li>" +
      "<li>The Cochrane Handbook (v6.5.1) discourages sequential methods as the main analysis. Section 10.15.3 allows them as a secondary analysis if planned in the protocol; section 21.3.5.1 says adjustment might be considered if updating or stopping depends on the results.</li></ul>" +
      '<details class="mt-4"><summary>R script for this replay</summary><pre id="living-r" style="overflow-x:auto;font-size:0.8rem" tabindex="0"></pre></details></div>';
    el("living-r").textContent = AlmLivingAnytime.rScript(p.rows, opts);
  }
  LMA.initLivingPage = function () { el("living-run").addEventListener("click", run); run(); };
})();
