/* p-curve/pcurve-ext-ui.js - page side of the statistics input mode, the binomial tests and the power estimate.
 * Called by the page's run(): PCurveExt.begin() on every analysis, then runStat() (statistics mode) or
 * legacy() (z / t modes, after the existing results are stored and drawn). Existing cells are never touched in
 * the legacy modes. Codes and names: P25 addendum 2, CONTRACT.md. */
(function (global) {
  "use strict";
  var refusal = null;
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function fmt(x, d) { return typeof x === "number" && Number.isFinite(x) ? x.toFixed(d === undefined ? 3 : d) : "—"; }
  function cell(q, text) { return '<td data-q="' + q + '">' + text + "</td>"; }
  function chip(ok, text) { return '<span class="chip ' + (ok ? "ok" : "bad") + '">' + text + "</span>"; }
  var LINE_TEXT = {
    E_SYNTAX: "not a recognised result line (one-sided tests, inequalities and extra words cannot be entered)",
    E_DF: "degrees of freedom must be whole numbers from 1 to 1,000,000 (F needs two)",
    E_NUM: "number too large", E_R: "a correlation must lie strictly between -1 and 1", E_NEG: "F and chi-squared cannot be negative",
    E_P: "p must be greater than 0 and at most 1", E_DIR_REDUNDANT: "z, t and r carry their own sign: remove the + or -",
    E_DIR_NONE: "F with df1 > 1 and chi-squared with df > 1 have no direction: remove the + or -",
    E_TINY: "p (or p/2) is too small for double precision"
  };
  var INPUT_TEXT = { E_EMPTY: "No results entered.", E_MANY: "More than 5,000 lines." };
  var BLOCK_TEXT = {
    K_LT_3: "fewer than 3 significant (p &lt; .05) results",
    KSIG_LT_3: "fewer than 3 results that are significant in the predicted direction",
    S_NO_SIGN_DF: "some results have no signed effect (F with df1 &gt; 1 or chi-squared with df &gt; 1)",
    S_NO_DIR: "some results need a direction (add + or - after F(1,df), chi2(1) or p)"
  };
  var BODIES = ["tests-body", "pu-body", "binpow-body", "sig-body", "star-body"];

  function syncDf() { var d = $("df"), t = $("test"); if (d && t) d.disabled = t.value === "stat"; }
  function begin() {
    refusal = null;
    syncDf();
    BODIES.forEach(function (id) { var b = $(id); if (b) b.removeAttribute("data-refused"); });
    ["binpow-body", "sig-body", "star-body"].forEach(function (id) { if ($(id)) $(id).innerHTML = ""; });
    if ($("signed-panel")) $("signed-panel").hidden = true;
    if ($("signed-note")) $("signed-note").innerHTML = "";
    if ($("refusal-list")) { $("refusal-list").innerHTML = ""; $("refusal-list").hidden = true; }
  }
  function refuseBlock(id, code, cols) {
    var b = $(id);
    if (!b) return;
    b.setAttribute("data-refused", code);
    b.innerHTML = '<tr><td colspan="' + cols + '">Not computed (' + code + "): " + (BLOCK_TEXT[code] || code) + ".</td></tr>";
  }

  // Binomial tests and power (both modes). A = export object.
  function renderBinPow(A) {
    var rows = [], row = function (label, c) { rows.push("<tr><td>" + label + "</td>" + c + "</tr>"); };
    row("Significant results with p &lt; .025", cell("binom_k25", String(A.binom_k25)));
    row("Share with p &lt; .025", cell("binom_share", fmt(A.binom_share)));
    row("Expected share under 33% power", cell("binom_exp33", fmt(A.binom_exp33)));
    row("Binomial test of right skew (one-tailed p)", cell("binom_skew_p", fmt(A.binom_skew_p)));
    row("Binomial test of flatter than 33% power (one-tailed p)", cell("binom_flat_p", fmt(A.binom_flat_p)));
    if (global.__almPcurveExt === true && "ext_binom_kh" in A) {
      row("Half curve (allmeta extension, not in the p-curve app): results with p &lt; .0125 of p &lt; .025", cell("ext_binom_kq", String(A.ext_binom_kq)) );
      row("Half curve (allmeta extension): number with p &lt; .025", cell("ext_binom_kh", String(A.ext_binom_kh)));
      row("Half curve (allmeta extension): binomial right skew p", cell("ext_binom_half_skew_p", fmt(A.ext_binom_half_skew_p)));
      row("Half curve (allmeta extension): binomial flatness p", cell("ext_binom_half_flat_p", fmt(A.ext_binom_half_flat_p)));
    }
    row("Estimated average power of the significant results", cell("power_hat", fmt(A.power_hat, 2)));
    row("Power: lower bound of the 90% interval", cell("power_lb", fmt(A.power_lb)));
    row("Power: upper bound of the 90% interval", cell("power_ub", fmt(A.power_ub)));
    if (A.power_codes && A.power_codes.length) rows.push('<tr><td colspan="2" class="hint">Power: ' + A.power_codes.map(esc).join(", ") + " (no value where shown as a dash).</td></tr>");
    $("binpow-body").innerHTML = rows.join("");
  }
  function legacy(results, ps, df) {
    Object.assign(results, global.PCurveExtEngine.analyzeLegacy(ps, df));
    renderBinPow(results);
  }

  function renderTests(A) {
    var rows = [];
    rows.push("<tr><td><code>Right-skew (full, Fisher 2014)</code></td>" + cell("fisher_chisq", "&#x3c7;&sup2; = " + fmt(A.fisher_chisq, 2)) + cell("fisher_p", fmt(A.fisher_p)) +
      "<td>" + chip(A.fisher_p < 0.05, A.fisher_p < 0.05 ? "evidential value" : "no evidential value") + "</td></tr>");
    var line = function (label, z, p, qz, qp, verdict, none) {
      rows.push(Number.isFinite(z) && z !== null
        ? "<tr><td><code>" + label + "</code></td>" + cell(qz, "Z = " + fmt(z, 2)) + cell(qp, fmt(p)) + "<td>" + verdict(p) + "</td></tr>"
        : "<tr><td><code>" + label + '</code></td><td>&mdash;</td><td>&mdash;</td><td><span class="chip bad">' + none + "</span></td></tr>");
    };
    var skew = function (p) { return chip(p < 0.05, p < 0.05 ? "right-skewed" : "not right-skewed"); };
    var flat = function (p) { return chip(!(p < 0.05), p < 0.05 ? "flatter than 33% power (inadequate)" : "not flatter than 33% power"); };
    line("Right-skew (full, Stouffer)", A.skew_full_z, A.skew_full_p, "skew_full_z", "skew_full_p", skew, "not computed");
    line("Right-skew (half, p&lt;.025, Stouffer)", A.skew_half_z, A.skew_half_p, "skew_half_z", "skew_half_p", skew, "no p &lt; .025");
    line("Flatness (full, vs 33% power)", A.flat_full_z, A.flat_full_p, "flat_full_z", "flat_full_p", flat, "not computed");
    line("Flatness (half, p&lt;.025, vs 33% power)", A.flat_half_z, A.flat_half_p, "flat_half_z", "flat_half_p", flat, "no p in range");
    $("tests-body").innerHTML = rows.join("");
  }
  function renderPu(A) {
    var r = function (label, q) { return "<tr><td>" + label + "</td>" + cell(q, fmt(A[q])) + "</tr>"; };
    $("pu-body").innerHTML = "<tr><td>Significant results (p-curve)</td>" + cell("k", String(A.k)) + "</tr>" +
      "<tr><td>Results significant in the predicted direction (p-uniform)</td>" + cell("pu_ksig", String(A.pu_ksig)) + "</tr>" +
      r("p-uniform effect estimate (&#948;, z-units)", "pu_est") + r("95% CI lower bound", "pu_ci_lb") + r("95% CI upper bound", "pu_ci_ub") +
      r("Test of no effect (L.0, z)", "pu_L0") + r("Test of no effect (one-tailed p)", "pu_pval0") +
      '<tr><td colspan="2" class="hint">&#948; is in z-units (not Cohen\'s d), each result treated as a z of unit variance; a dash means no root in the search interval.</td></tr>';
  }

  // Statistics mode. Returns the export object, or null for an input refusal. drawCurve is the page's own plot.
  function runStat(text, drawCurve) {
    var parsed = global.PCurveEngine.parseStats(text), note = $("input-note");
    if (parsed.refusal) {
      refusal = parsed.refusal;
      BODIES.forEach(function (id) { if ($(id)) $(id).innerHTML = ""; });
      $("plot").innerHTML = "";
      if (note) note.innerHTML = "Nothing analysed: " + (refusal.lines.length ? refusal.lines.length + " line" + (refusal.lines.length === 1 ? "" : "s") + " refused (listed below); correct or remove every refused line." : INPUT_TEXT[refusal.codes[0]]);
      var list = $("refusal-list");
      list.innerHTML = refusal.lines.length
        ? refusal.lines.map(function (l) { return '<li data-line="' + l.line + '" data-code="' + l.code + '">Line ' + l.line + ": <code>" + esc(l.text) + "</code> &mdash; " + l.code + ": " + esc(LINE_TEXT[l.code]) + "</li>"; }).join("")
        : '<li data-line="0" data-code="' + refusal.codes[0] + '">' + INPUT_TEXT[refusal.codes[0]] + "</li>";
      list.hidden = false;
      return null;
    }
    var A = global.PCurveEngine.analyzeStats(parsed.entries);
    if (note) note.innerHTML = A.n_entries + " result" + (A.n_entries === 1 ? "" : "s") + " read; " + A.pcurve_status.counts.k + " significant (two-sided p &lt; .05), " + A.n_nonsig + " not significant; " + A.n_sig_opposite + " significant in the opposite direction (the p-curve uses them, whatever their sign).";
    if (A.pcurve_status.ok) {
      renderTests(A); renderBinPow(A);
      if (A.plot_expected33) drawCurve(A); else $("plot").innerHTML = "";
    } else {
      refuseBlock("tests-body", A.pcurve_status.code, 4); refuseBlock("binpow-body", A.pcurve_status.code, 2); $("plot").innerHTML = "";
    }
    if (A.pu_status.ok) renderPu(A);
    else {                                         // AMENDMENT_1 display set: k stays shown when only p-uniform is refused
      refuseBlock("pu-body", A.pu_status.code, 2);
      if (A.pcurve_status.ok) $("pu-body").innerHTML = "<tr><td>Significant results (p-curve)</td>" + cell("k", String(A.k)) + "</tr>" + $("pu-body").innerHTML;
    }
    [["pb_status", "sig-body"], ["star_status", "star-body"]].forEach(function (s) { if (A[s[0]] && !A[s[0]].ok) refuseBlock(s[1], A[s[0]].code, 2); });
    if (A.pb_status && A.pb_status.ok && global.PCurveExt.renderSig) global.PCurveExt.renderSig(A);      // next-stage hooks
    if (A.star_status && A.star_status.ok && global.PCurveExt.renderStar) global.PCurveExt.renderStar(A);
    var c = A.pu_status.counts;
    $("signed-note").innerHTML = /^S_/.test(A.pu_status.code || "")
      ? "Signed analyses need a direction for every entered result. Without one: " + Object.keys(c).filter(function (k) { return c[k] > 0; }).map(function (k) { return c[k] + " (" + k + ": " + BLOCK_TEXT[k] + ")"; }).join("; ") + ". Nothing was dropped."
      : "Signed analyses use z with the sign of the statistic or the typed direction; + means the predicted direction.";
    if ($("signed-panel")) $("signed-panel").hidden = false;
    return A;
  }

  global._almPcurveRefusal = function () { return refusal; };
  global.PCurveExt = { begin: begin, runStat: runStat, legacy: legacy, syncDf: syncDf };
})(typeof window !== "undefined" ? window : globalThis);
