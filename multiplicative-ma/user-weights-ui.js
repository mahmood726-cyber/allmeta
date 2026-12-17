/* user-weights-ui.js: the "Weights of your own choosing" panel of the multiplicative-ma page.
 * Engine: user-weights.js (AlmUserWeights). The panel mounts itself as the last section of <main>. */
(function () {
  "use strict";
  if (typeof document === "undefined" || !document.querySelector) return;
  var U = window.AlmUserWeights;
  var main = document.querySelector("main");
  if (!U || !main || typeof main.appendChild !== "function" || document.getElementById("alm-userw")) return;

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function fmt(x, d) {
    if (x === null || x === undefined || (typeof x === "number" && isNaN(x))) return "–";
    if (!isFinite(x)) return x > 0 ? "∞" : "−∞";
    var a = Math.abs(x), s;
    if (a !== 0 && (a < 1e-4 || a >= 1e6)) s = x.toExponential(3);
    else s = x.toFixed(d === undefined ? 4 : d);
    return s.replace("-", "−");
  }
  function fmtP(p) {
    if (p === null || p === undefined || isNaN(p)) return "–";
    if (p < 1e-4) return p === 0 ? "< 1e-300" : p.toExponential(2);
    return p.toFixed(4);
  }
  function cell(key, value, text) { return '<td data-key="' + key + '" data-value="' + (value === null || value === undefined ? "" : value) + '">' + text + "</td>"; }

  var SCHEME_LABEL = {
    iv: "Inverse variance, 1 / variance (IVhet)", n: "Sample size", unit: "Equal weights (unweighted mean)", custom: "The weight column (for example a quality score)"
  };
  var examples = U.EXAMPLES || {};
  var exNames = Object.keys(examples);

  var sec = document.createElement("section");
  sec.id = "alm-userw";
  sec.className = "panel";
  sec.setAttribute("data-alm-noautosave", "");
  sec.setAttribute("aria-labelledby", "uw-title");
  sec.innerHTML =
    '<style>#alm-userw{min-width:0;max-width:100%;box-sizing:border-box}#alm-userw select,#alm-userw label,#alm-userw textarea{max-width:100%;box-sizing:border-box}#alm-userw label{min-width:0}#alm-userw p,#alm-userw .hint,#alm-userw li{overflow-wrap:anywhere}#alm-userw textarea{width:100%}</style>' +
    '<h2 id="uw-title">Weights of your own choosing: IVhet, sample size, quality</h2>' +
    '<p>A random-effects analysis moves weight from large studies to small ones as heterogeneity grows. Here the weights stay as you choose them, and only the <em>variance</em> of the weighted mean allows for heterogeneity: Σa²(v + τ²) / (Σa)². With inverse-variance weights and the DerSimonian-Laird τ² this is the inverse variance heterogeneity (IVhet) model of Doi and colleagues (2015). It is metafor <code>rma(yi, vi, weights = )</code>.</p>' +
    '<div style="display:flex;gap:0.4rem 1rem;align-items:center;flex-wrap:wrap">' +
      (exNames.length ? '<label class="hint">Example <select id="uw-example">' + exNames.map(function (n) { return '<option value="' + esc(n) + '">' + esc(examples[n].title) + "</option>"; }).join("") + "</select></label>" : "") +
      '<button type="button" id="uw-copy" class="ghost">Copy the studies from the box at the top</button>' +
    "</div>" +
    '<label><span class="lbl">One study per line: <code>label, effect, SE, sample size, weight</code> (the last two are optional)</span>' +
      '<textarea id="uw-data" spellcheck="false" rows="9" aria-describedby="uw-data-hint"></textarea>' +
      '<span class="hint" id="uw-data-hint">Or start with a heading line naming the columns, in any order: <code>label</code>, <code>yi</code>, <code>sei</code> or <code>vi</code>, <code>ni</code>, <code>weight</code>. Values separated by comma, semicolon or tab; decimal point, not comma. Lines starting with # are ignored.</span>' +
    "</label>" +
    '<div style="display:flex;gap:0.4rem 1rem;align-items:center;margin-top:0.5rem;flex-wrap:wrap">' +
      '<label class="hint">Weights <select id="uw-scheme">' + U.SCHEMES.map(function (s) { return '<option value="' + s + '">' + SCHEME_LABEL[s] + "</option>"; }).join("") + "</select></label>" +
      '<label class="hint">τ² estimator <select id="uw-method">' + U.METHODS.map(function (m) { return '<option value="' + m + '">' + m + " – " + U.METHOD_LABEL[m] + "</option>"; }).join("") + "</select></label>" +
      '<label class="hint">Interval <select id="uw-test"><option value="z">z (normal)</option><option value="t">t (k − 1 df)</option><option value="knha">Knapp-Hartung</option><option value="adhoc">Knapp-Hartung, floored (ad hoc)</option></select></label>' +
      '<label class="hint">Confidence level <select id="uw-level"><option value="0.9">90%</option><option value="0.95" selected>95%</option><option value="0.99">99%</option></select></label>' +
    "</div>" +
    '<div style="display:flex;gap:0.5rem;align-items:center;margin-top:0.5rem;flex-wrap:wrap">' +
      '<button type="button" id="uw-run" class="primary">Pool with these weights</button>' +
      '<button type="button" id="uw-csv" class="ghost" disabled>Download CSV</button>' +
      '<span id="uw-status" role="status" aria-live="polite" class="hint"></span>' +
    "</div>" +
    '<div id="uw-notice" role="alert"></div>' +
    '<div id="uw-out" hidden>' +
      '<div id="uw-table" tabindex="0" role="region" aria-label="Pooled estimates" style="overflow-x:auto"></div>' +
      '<p id="uw-summary"></p>' +
      '<ul id="uw-notes" class="hint"></ul>' +
      '<details><summary>Weight of each study</summary><div id="uw-studies" tabindex="0" role="region" aria-label="Weight of each study" style="overflow-x:auto;max-height:22rem;overflow-y:auto"></div></details>' +
      '<details><summary>R code (metafor) for this analysis</summary><pre id="uw-rcode" tabindex="0" style="overflow-x:auto;white-space:pre"></pre></details>' +
    "</div>" +
    '<p class="hint">Checked against metafor in R: see <code>validate/README-user-weights.md</code>. The quality-effects model of Doi and Thalib redistributes weight by its own rule and is not computed here; a quality score used directly as the weight is a simpler analysis.</p>';
  // After <main>, not as a row of its grid: at phone width on WebKit the R-check section, which is
  // the last row of that grid, lay over the lower part of this panel (its run button could not be
  // clicked). Outside the grid the panel is an ordinary block with the same side margins.
  sec.style.margin = "0 clamp(1rem, 3vw, 3rem) 1.5rem";
  main.parentNode.insertBefore(sec, main.nextSibling);

  function $(id) { return document.getElementById(id); }
  var last = null;

  function exampleText(name) {
    var e = examples[name];
    if (!e) return "";
    var L = ["label; yi; vi" + (e.ni ? "; ni" : "") + (e.weight ? "; weight" : "")];
    for (var i = 0; i < e.yi.length; i++)
      L.push([e.labels[i], e.yi[i], e.vi[i]].concat(e.ni ? [e.ni[i]] : []).concat(e.weight ? [e.weight[i]] : []).join("; "));
    return L.join("\n");
  }
  function clearOut(msg) {
    last = null;
    $("uw-out").hidden = true;
    $("uw-csv").disabled = true;
    $("uw-status").textContent = msg || "";
  }
  function notice(html) { $("uw-notice").innerHTML = html ? '<div class="note">' + html + "</div>" : ""; }

  function run() {
    notice("");
    var parsed = U.parse($("uw-data").value);
    if (parsed.error) { clearOut(""); notice(esc(parsed.error)); return; }
    var rows = parsed.rows;
    var rej = parsed.rejected.length ? "<strong>" + parsed.rejected.length + " line" + (parsed.rejected.length === 1 ? "" : "s") + " left out:</strong> " +
      parsed.rejected.slice(0, 5).map(function (r) { return "line " + r.line + " (" + esc(r.reason) + ")"; }).join("; ") + (parsed.rejected.length > 5 ? "; …" : "") : "";
    if (!rows.length) { clearOut(""); notice("No studies could be read. " + rej); return; }
    var scheme = $("uw-scheme").value, method = $("uw-method").value, test = $("uw-test").value, level = Number($("uw-level").value);
    var res;
    try {
      res = U.fit(rows.map(function (r) { return r.yi; }), rows.map(function (r) { return r.vi; }), {
        scheme: scheme, method: method, test: test, level: level,
        ni: rows.map(function (r) { return r.ni === null ? NaN : r.ni; }),
        weights: rows.map(function (r) { return r.weight === null ? NaN : r.weight; })
      });
    } catch (e) {
      clearOut("");
      notice(esc(e.userMessage || ("Could not compute: " + e.message)) + (rej ? "<br>" + rej : ""));
      return;
    }
    notice(rej);
    last = { rows: rows, res: res };
    var pct = Math.round(level * 100) + "%";
    var statName = test === "z" ? "z" : "t";
    function row(key, name, o, extra) {
      return "<tr><th scope=\"row\">" + name + "</th>" +
        cell(key + ".mu", o.mu, fmt(o.mu)) + cell(key + ".se", o.se, fmt(o.se)) +
        cell(key + ".ci", o.ciLo + "," + o.ciHi, fmt(o.ciLo) + " to " + fmt(o.ciHi)) +
        cell(key + ".stat", o.stat, o.stat === undefined ? "–" : fmt(o.stat, 3)) + cell(key + ".p", o.p, o.p === undefined ? "–" : fmtP(o.p)) +
        "<td>" + (extra || "") + "</td></tr>";
    }
    var h = '<table><thead><tr><th scope="col">Analysis</th><th scope="col">Estimate</th><th scope="col">SE</th><th scope="col">' + pct + ' CI</th><th scope="col">' + statName + '</th><th scope="col">p</th><th scope="col">Note</th></tr></thead><tbody>';
    h += row("uw", "Chosen weights" + (scheme === "iv" && method === "DL" && test === "z" ? " (IVhet)" : ""), res, "variance allows for τ²");
    if (res.robust) h += row("rob", "Chosen weights, sandwich SE", { mu: res.mu, se: res.robust.se, ciLo: res.robust.ciLo, ciHi: res.robust.ciHi, stat: res.robust.stat, p: res.robust.p }, "t with " + res.robust.df + " df; uses no τ²");
    h += row("iv", "Usual random effects", res.iv, "weights 1 / (v + τ²)");
    h += row("fe", "Common effect", res.fe, "weights 1 / v, z interval");
    h += "</tbody></table>";
    $("uw-table").innerHTML = h;

    var s = "k = " + res.k + ". τ² = <span data-key=\"uw.tau2\" data-value=\"" + res.tau2 + "\">" + fmt(res.tau2) + "</span> (" + esc(res.methodLabel) + ")" +
      ", I² = <span data-key=\"uw.I2\" data-value=\"" + res.I2 + "\">" + fmt(res.I2, 1) + "%</span>" +
      ", Q = <span data-key=\"uw.Q\" data-value=\"" + res.Q + "\">" + fmt(res.Q, 2) + "</span> on " + res.Qdf + " df (p = " + fmtP(res.Qp) + ").";
    if (res.piLo !== undefined) s += " " + pct + " prediction interval <span data-key=\"uw.pi\" data-value=\"" + res.piLo + "," + res.piHi + "\">" + fmt(res.piLo) + " to " + fmt(res.piHi) + "</span>" +
      (test === "z" && res.piLoT !== undefined ? " (as metafor, normal quantile; with t on " + res.Qdf + " df: <span data-key=\"uw.pit\" data-value=\"" + res.piLoT + "," + res.piHiT + "\">" + fmt(res.piLoT) + " to " + fmt(res.piHiT) + "</span>)" : "") + ".";
    s += " The chosen weights give a variance <span data-key=\"uw.eff\" data-value=\"" + res.efficiency + "\">" + fmt(1 / res.efficiency, 2) + "</span> times that of the usual random-effects weights at the same τ²; the weight is spread as if over <span data-key=\"uw.keff\" data-value=\"" + res.kEff + "\">" + fmt(res.kEff, 1) + "</span> equally weighted studies.";
    $("uw-summary").innerHTML = s;

    var notes = [];
    if (test === "knha" || test === "adhoc") notes.push("Knapp-Hartung factor " + fmt(res.s2w, 4) + ": as in metafor it is computed from the usual random-effects fit (weights 1 / (v + τ²)), also when other weights give the estimate.");
    if (res.tau2 === 0 && method !== "FE") notes.push("τ² is estimated as 0, so the variance is that of a weighted mean of studies sharing one effect.");
    if (method === "GENQ" && res.tau2Raw < 0) notes.push("The generalised Q estimate was negative (" + fmt(res.tau2Raw) + ") and is set to 0.");
    var zeros = res.studies.filter(function (x) { return x.a === 0; }).length;
    if (zeros) notes.push(zeros + " stud" + (zeros === 1 ? "y has" : "ies have") + " weight 0: they do not move the estimate but still count in τ², Q and the degrees of freedom, as in metafor.");
    if (scheme === "custom") notes.push("A quality score used as the weight is not the quality-effects model of Doi and Thalib.");
    notes.push("Without the allowance for heterogeneity the SE of this weighted mean would be " + fmt(res.seNaive) + ".");
    $("uw-notes").innerHTML = notes.map(function (n) { return "<li>" + n + "</li>"; }).join("");

    var t = '<table><thead><tr><th scope="col">Study</th><th scope="col">Effect</th><th scope="col">Variance</th><th scope="col">Chosen weight %</th><th scope="col">Random effects %</th><th scope="col">Common effect %</th></tr></thead><tbody>';
    for (var i = 0; i < res.studies.length; i++) {
      var st = res.studies[i];
      t += "<tr><th scope=\"row\">" + esc(rows[i].label) + "</th><td>" + fmt(st.yi) + "</td><td>" + fmt(st.vi) + "</td>" +
        cell("w." + i, st.weight, fmt(st.weight, 2)) + "<td>" + fmt(st.weightIV, 2) + "</td><td>" + fmt(st.weightFE, 2) + "</td></tr>";
    }
    $("uw-studies").innerHTML = t + "</tbody></table>";
    $("uw-rcode").textContent = U.rCode(rows, { scheme: scheme, method: method, test: test, level: level });
    $("uw-out").hidden = false;
    $("uw-csv").disabled = false;
    $("uw-status").textContent = "Pooled " + res.k + " studies.";
  }

  function stale() { if (last) clearOut("Inputs changed: press the button to pool again."); }
  $("uw-run").addEventListener("click", run);
  ["uw-scheme", "uw-method", "uw-test", "uw-level"].forEach(function (id) { $(id).addEventListener("change", stale); });
  $("uw-data").addEventListener("input", stale);
  if ($("uw-example")) $("uw-example").addEventListener("change", function () {
    var e = examples[this.value];
    $("uw-data").value = exampleText(this.value);
    if (e && e.scheme) $("uw-scheme").value = e.scheme;
    stale(); notice("");
  });
  $("uw-copy").addEventListener("click", function () {
    var src = document.getElementById("data"), out = ["yi, sei, label"], n = 0;
    if (src) String(src.value).split(/\r?\n/).forEach(function (line) {
      var t = line.trim();
      if (!t || t.charAt(0) === "#") return;
      var f = t.split(",");
      if (f.length < 2) return;
      var lab = f.slice(2).join(" ").replace(/"/g, "").trim();
      out.push(f[0].trim() + ", " + f[1].trim() + ", " + (lab || "Study " + (n + 1)).replace(/[,;\t]/g, " "));
      n++;
    });
    if (!n) { notice("The box at the top holds no studies."); return; }
    $("uw-data").value = out.join("\n");
    $("uw-scheme").value = "iv";
    stale(); notice("");
    $("uw-status").textContent = "Copied " + n + " studies.";
  });
  $("uw-csv").addEventListener("click", function () {
    if (!last) return;
    var blob = new Blob([U.csv(last.rows, last.res)], { type: "text/csv" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "user-weights.csv";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });

  if (exNames.length) { $("uw-data").value = exampleText(exNames[0]); if (examples[exNames[0]].scheme) $("uw-scheme").value = examples[exNames[0]].scheme; }
  window._almUserWeights = function () { return last; };
})();
