/* Fractional polynomial panel of the dose-response-ma page. Mounts itself after <main>; reads the
 * study rows and the covariance choice of the page; the estimation is fracpol.js + shared/dose-response.js. */
(function () {
  "use strict";
  var FP = window.AlmFracPol, DR = window.AlmDoseResponse;
  if (!FP || !DR || document.getElementById("alm-fracpol")) return;
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function sig(x, s) { if (!(typeof x === "number" && isFinite(x))) return "—"; if (x === 0) return "0"; var a = Math.abs(x); return (a >= 1e-3 && a < 1e5) ? String(+x.toPrecision(s || 4)) : x.toExponential((s || 4) - 1); }
  function fx(x, d) { return (typeof x === "number" && isFinite(x)) ? x.toFixed(d) : "—"; }
  function pfmt(p) { return !(typeof p === "number" && isFinite(p)) ? "—" : (p < 0.0001 ? "< 0.0001" : p.toFixed(4)); }
  function numList(text, field) {
    var t = String(text || "").trim(); if (!t) return [];
    return t.split(/[,;\s]+/).filter(Boolean).map(function (tok, i) {
      if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(tok) || !isFinite(Number(tok))) throw new Error(field + ', entry ' + (i + 1) + ': enter a number with a decimal point; found "' + tok + '".');
      return Number(tok);
    });
  }
  function oneNum(text, field) { var v = numList(text, field); if (v.length > 1) throw new Error(field + ": enter one number."); return v.length ? v[0] : null; }

  var sec = document.createElement("section");
  sec.id = "alm-fracpol"; sec.className = "panel"; sec.setAttribute("aria-labelledby", "fp-h");
  sec.style.cssText = "margin:0 clamp(1rem,3vw,3rem) 1.5rem;min-width:0;max-width:100%;contain:inline-size";
  sec.innerHTML =
    '<h2 id="fp-h">Fractional polynomials</h2>' +
    '<p class="note" style="max-width:90ch">Fits every curve of the form β₁x<sup>p</sup> (first degree) or β₁x<sup>p₁</sup> + β₂x<sup>p₂</sup> (second degree) with x = (dose + shift) / scale and powers from the set below (power 0 is log x; a repeated power gives x<sup>p</sup> and x<sup>p</sup>·log x), ranks them, and reports the best one with its curve. It uses the study rows and the within-study covariance chosen above, with the one-stage approach. Same model as <code>dosresmeta</code> with <code>fracpol()</code> terms.</p>' +
    '<div style="display:grid;gap:.6rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr));align-items:end">' +
      '<div><label for="fp-degree">Degree</label><select id="fp-degree" data-alm-noautosave style="width:100%"><option value="both" selected>First and second degree</option><option value="2">Second degree only</option><option value="1">First degree only</option></select></div>' +
      '<div><label for="fp-rank">Rank the curves by</label><select id="fp-rank" data-alm-noautosave style="width:100%"><option value="ml" selected>Random effects, maximum likelihood</option><option value="fixed">Fixed effect</option></select></div>' +
      '<div><label for="fp-method">Estimate the chosen curve by</label><select id="fp-method" data-alm-noautosave style="width:100%"><option value="reml" selected>Random effects, REML</option><option value="ml">Random effects, ML</option><option value="fixed">Fixed effect</option></select></div>' +
      '<div><label for="fp-choice">Curve to report</label><select id="fp-choice" data-alm-noautosave style="width:100%"><option value="best" selected>Lowest AIC</option><option value="fp2">Best second degree</option><option value="fp1">Best first degree</option></select></div>' +
      '<div><label for="fp-powers">Powers</label><input type="text" id="fp-powers" data-alm-noautosave autocomplete="off" value="-2, -1, -0.5, 0, 0.5, 1, 2, 3"></div>' +
      '<div><label for="fp-shift">Shift (blank: as dosresmeta)</label><input type="text" id="fp-shift" data-alm-noautosave autocomplete="off" inputmode="decimal"></div>' +
      '<div><label for="fp-scale">Scale (blank: as dosresmeta)</label><input type="text" id="fp-scale" data-alm-noautosave autocomplete="off" inputmode="decimal"></div>' +
    '</div>' +
    '<p style="margin:.8rem 0 0"><button type="button" id="fp-run" class="primary">Fit fractional polynomials</button></p>' +
    '<div id="fp-msg" role="status" aria-live="polite"></div>' +
    '<div id="fp-out" hidden>' +
      '<div id="fp-headline" class="stat" style="margin-top:.8rem"></div>' +
      '<h3 style="font-size:.95rem;margin:1rem 0 .3rem">Chosen curve</h3>' +
      '<div class="scroll" tabindex="0" role="region" aria-label="Coefficients of the chosen curve"><table><thead><tr><th scope="col">Term</th><th scope="col" class="num">Estimate</th><th scope="col" class="num">SE</th><th scope="col" class="num">z</th><th scope="col" class="num">p</th><th scope="col" class="num">95% CI</th></tr></thead><tbody id="fp-coef"></tbody></table></div>' +
      '<p class="note" id="fp-fitnote"></p>' +
      '<div class="scroll" tabindex="0" role="region" aria-label="Predicted relative risks from the chosen curve"><table><thead><tr><th scope="col" class="num">Dose</th><th scope="col" class="num">RR</th><th scope="col" class="num">95% CI</th><th scope="col" class="num">log RR</th><th scope="col" class="num">SE</th></tr></thead><tbody id="fp-pred"></tbody></table></div>' +
      '<div id="fp-plot" style="max-width:640px;margin-top:.6rem"></div>' +
      '<h3 style="font-size:.95rem;margin:1rem 0 .3rem">Comparisons</h3>' +
      '<div class="scroll" tabindex="0" role="region" aria-label="Deviance comparisons"><table><thead><tr><th scope="col">Comparison</th><th scope="col" class="num">Deviance difference</th><th scope="col" class="num">df</th><th scope="col" class="num">p</th></tr></thead><tbody id="fp-tests"></tbody></table></div>' +
      '<p class="note" id="fp-testnote"></p>' +
      '<h3 style="font-size:.95rem;margin:1rem 0 .3rem">All curves, best first</h3>' +
      '<div class="scroll" tabindex="0" role="region" aria-label="All fitted fractional polynomials, ranked" style="max-height:22rem;overflow-y:auto"><table><thead><tr><th scope="col" class="num">Rank</th><th scope="col">Powers</th><th scope="col" class="num">Deviance</th><th scope="col" class="num">AIC</th><th scope="col" class="num">AIC − best</th><th scope="col">Coefficients (SE)</th></tr></thead><tbody id="fp-rank-body"></tbody></table></div>' +
      '<p style="margin:.8rem 0 0;display:flex;gap:.5rem;flex-wrap:wrap"><button type="button" id="fp-csv">Download CSV</button><button type="button" id="fp-rdl">Download R code</button><button type="button" id="fp-rshow" aria-expanded="false" aria-controls="fp-rcode">Show R code</button></p>' +
      '<pre id="fp-rcode" hidden tabindex="0" style="white-space:pre-wrap;overflow-wrap:anywhere;font-size:.75rem;background:var(--input-bg);border:1px solid var(--border);border-radius:6px;padding:.6rem;max-height:20rem;overflow:auto"></pre>' +
    '</div>' +
    '<p class="note" style="max-width:90ch;margin-top:.8rem">Checked against R: <code>dosresmeta</code> 2.2.0 on 19 data sets and against the exact maximum of the log-likelihood (<code>validate/README-fracpol.md</code>). The curves are ranked by the one-stage likelihood of the log relative risks; restricted (REML) and two-stage likelihoods depend on the scale of the dose terms and cannot be compared between powers, so they are not used for ranking. AIC counts coefficients and variance parameters, not the powers that were searched. Royston &amp; Altman 1994, <em>Appl Stat</em> 43:429; Bagnardi et al. 2004, <em>Am J Epidemiol</em> 159:1077; Crippa &amp; Orsini 2016, <em>J Stat Softw</em> 72(c01).</p>';
  var main = document.getElementById("main") || document.querySelector("main");
  if (main && main.parentNode) main.parentNode.insertBefore(sec, main.nextSibling); else document.body.appendChild(sec);

  var last = null;
  window._almLastFracPol = function () { return last; };
  function msg(text, kind) { $("fp-msg").innerHTML = text ? "<div class='msg " + (kind || "err") + "'>" + esc(text) + "</div>" : ""; }
  function dark() { return window.matchMedia && matchMedia("(prefers-color-scheme:dark)").matches; }

  function plot(final, xref, studies) {
    var W = 640, H = 360, L = 58, R = 14, T = 16, B = 44, pw = W - L - R, ph = H - T - B, fg = dark() ? "#e7e4dc" : "#15181d", acc = dark() ? "#6aa6d4" : "#2c5e8a";
    var d0 = final.doseRange[0], d1 = final.doseRange[1], n = 120, ds = [], i;
    for (i = 0; i <= n; i++) ds.push(d0 + (d1 - d0) * i / n);
    var pr; try { pr = final.predict(ds, xref); } catch (e) { return ""; }
    var pts = []; studies.forEach(function (s) { var ref = s.rows.filter(function (r) { return !(r.se > 0); })[0]; if (!ref) return;
      var a = final.predict([ref.dose], xref)[0].logRR; s.rows.forEach(function (r) { if (r.se > 0) pts.push({ d: r.dose, y: r.logrr + a }); }); });
    var ys = [0]; pr.forEach(function (p) { ys.push(p.ciLo, p.ciHi); });
    var ylo = Math.min.apply(null, ys), yhi = Math.max.apply(null, ys), pad = (yhi - ylo) * 0.06 || 0.1; ylo -= pad; yhi += pad;
    var x = function (d) { return L + (d - d0) / ((d1 - d0) || 1) * pw; }, y = function (v) { return T + ph - (v - ylo) / (yhi - ylo) * ph; };
    var p = ["<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 " + W + " " + H + "' width='" + W + "' height='" + H + "' role='img' aria-label='Fractional polynomial dose-response curve " + esc(FP.label(final.powers)) + " with 95% confidence band' style='max-width:100%;height:auto;font:12px system-ui,sans-serif'>"];
    p.push("<rect x='" + L + "' y='" + T + "' width='" + pw + "' height='" + ph + "' fill='none' stroke='" + fg + "' stroke-opacity='0.35'/>");
    var rrT = [];
    [1, 0.8, 0.67, 0.5, 0.33, 0.2, 0.1, 1.25, 1.5, 2, 3, 5, 10].forEach(function (v) { var l = Math.log(v); if (l < ylo || l > yhi) return; if (rrT.every(function (u) { return Math.abs(y(Math.log(u)) - y(l)) >= 16; })) rrT.push(v); });
    rrT.forEach(function (v) { var yy = y(Math.log(v)).toFixed(1); p.push("<line x1='" + L + "' x2='" + (W - R) + "' y1='" + yy + "' y2='" + yy + "' stroke='" + fg + "' stroke-opacity='" + (v === 1 ? 0.6 : 0.12) + "'/><text x='" + (L - 6) + "' y='" + (+yy + 4) + "' text-anchor='end' fill='" + fg + "'>" + v + "</text>"); });
    for (i = 0; i <= 5; i++) { var dv = d0 + (d1 - d0) * i / 5; p.push("<text x='" + x(dv).toFixed(1) + "' y='" + (T + ph + 16) + "' text-anchor='middle' fill='" + fg + "'>" + sig(dv, 3) + "</text>"); }
    pts.forEach(function (q) { var yy = y(q.y); if (yy < T || yy > T + ph) return; p.push("<circle cx='" + x(q.d).toFixed(1) + "' cy='" + yy.toFixed(1) + "' r='2.6' fill='none' stroke='" + fg + "' stroke-opacity='0.45'/>"); });
    var up = pr.map(function (q, j) { return (j ? "L" : "M") + x(q.dose).toFixed(1) + "," + y(q.ciHi).toFixed(1); }).join(" "), dn = pr.slice().reverse().map(function (q) { return "L" + x(q.dose).toFixed(1) + "," + y(q.ciLo).toFixed(1); }).join(" ");
    p.push("<path d='" + up + " " + dn + " Z' fill='" + acc + "' fill-opacity='0.18'/>");
    p.push("<path d='" + pr.map(function (q, j) { return (j ? "L" : "M") + x(q.dose).toFixed(1) + "," + y(q.logRR).toFixed(1); }).join(" ") + "' fill='none' stroke='" + acc + "' stroke-width='2'/>");
    p.push("<text x='" + (L + pw / 2) + "' y='" + (H - 8) + "' text-anchor='middle' fill='" + fg + "'>Dose (reference " + esc(sig(xref, 4)) + ")</text>");
    p.push("<text transform='translate(14," + (T + ph / 2) + ") rotate(-90)' text-anchor='middle' fill='" + fg + "'>Relative risk (log scale)</text></svg>");
    return p.join("");
  }

  function run() {
    last = null; $("fp-out").hidden = true; msg("");
    try {
      if (typeof window._almDoseResponseParse !== "function") throw new Error("The page's study reader is not available.");
      var studies = window._almDoseResponseParse($("f-data").value);
      if (!studies.length) throw new Error("Enter the study rows above first.");
      var cov = $("f-cov").value, powers = numList($("fp-powers").value, "Powers"), shift = oneNum($("fp-shift").value, "Shift"), scale = oneNum($("fp-scale").value, "Scale");
      if (!powers.length) throw new Error("Powers: enter at least one power.");
      if (scale !== null && !(scale > 0)) throw new Error("Scale: must be greater than 0.");
      var degree = $("fp-degree").value;
      if (degree !== "1" && powers.length < 1) throw new Error("Powers: enter at least one power.");
      var s = FP.search(studies, { powers: powers, degree: degree, rank: $("fp-rank").value, covariance: cov, shift: shift, scale: scale });
      if (!s.ok) throw new Error(s.error);
      var choice = $("fp-choice").value, chosen = choice === "fp2" ? (s.bestFP2 || s.best) : choice === "fp1" ? (s.bestFP1 || s.best) : s.best;
      var method = $("fp-method").value;
      var final = FP.fit(studies, chosen.powers, { shift: s.shift, scale: s.scale, covariance: cov, proc: "1stage", method: method });
      if (!final.ok) throw new Error(final.error);
      var xrefIn = oneNum($("f-xref").value, "Reference dose"), xref = xrefIn === null ? final.doseRange[0] : xrefIn;
      if (!(xref + s.shift > 0)) throw new Error("Reference dose: the reference dose plus the shift (" + sig(s.shift, 4) + ") must be greater than 0.");
      var pd = numList($("f-pdoses").value, "Doses to report");
      if (!pd.length) { var nonref = []; studies.forEach(function (st) { st.rows.forEach(function (r) { if (r.se > 0) nonref.push(r.dose); }); }); nonref.sort(function (a, b) { return a - b; });
        pd = [0.1, 0.25, 0.5, 0.75, 0.9].map(function (q) { return +DR._quantile7(nonref, q).toPrecision(3); }).filter(function (d, i, a) { return a.indexOf(d) === i; }); }
      pd.forEach(function (d) { if (!(d + s.shift > 0)) throw new Error("Doses to report: dose " + d + " plus the shift (" + sig(s.shift, 4) + ") must be greater than 0."); });
      var preds = final.predict(pd, xref);
      // render
      var hd = "Lowest AIC: <strong>" + esc(s.best.label) + "</strong> among " + s.ranked.length + " curves (" + (s.rank === "ml" ? "one-stage maximum likelihood" : "one-stage fixed effect") + "). Reported curve: <strong>" + esc(chosen.label) + "</strong>, x = (dose + " + esc(sig(s.shift, 6)) + ") / " + esc(sig(s.scale, 6)) + "; " + final.k + " studies, " + final.nobs + " non-reference doses.";
      $("fp-headline").innerHTML = hd;
      $("fp-coef").innerHTML = final.coef.map(function (b, i) { var se = Math.sqrt(final.vcov[i][i]), z = b / se, p = 2 * (1 - normCdf(Math.abs(z)));
        return "<tr><th scope='row'>" + esc(final.names[i]) + "</th><td class='num'>" + sig(b, 5) + "</td><td class='num'>" + sig(se, 4) + "</td><td class='num'>" + fx(z, 3) + "</td><td class='num'>" + pfmt(p) + "</td><td class='num'>" + sig(b - 1.959963984540054 * se, 4) + " to " + sig(b + 1.959963984540054 * se, 4) + "</td></tr>"; }).join("");
      var note = "Estimated by the one-stage approach, " + (method === "reml" ? "REML" : method === "ml" ? "maximum likelihood" : "fixed effect") + "; log-likelihood " + fx(final.logLik, 4) + ".";
      if (final.Psi) note += " Between-study covariance Ψ: " + final.Psi.map(function (r) { return r.map(function (v) { return sig(v, 3); }).join(", "); }).join(" ; ") + ".";
      if (final.wald) note += " Wald test of all terms: χ² = " + fx(final.wald.chi2, 3) + " on " + final.wald.df + " df, p " + (final.wald.p < 0.0001 ? "< 0.0001" : "= " + final.wald.p.toFixed(4)) + ".";
      $("fp-fitnote").textContent = note;
      $("fp-pred").innerHTML = "<tr><td class='num'>" + sig(xref, 4) + " (reference)</td><td class='num'>1</td><td class='num'>—</td><td class='num'>0</td><td class='num'>—</td></tr>" +
        preds.map(function (p) { return "<tr><td class='num'>" + sig(p.dose, 4) + "</td><td class='num'>" + sig(p.rr, 4) + "</td><td class='num'>" + sig(p.rrLo, 4) + " to " + sig(p.rrHi, 4) + "</td><td class='num'>" + sig(p.logRR, 4) + "</td><td class='num'>" + sig(p.se, 4) + "</td></tr>"; }).join("");
      $("fp-plot").innerHTML = plot(final, xref, studies);
      $("fp-tests").innerHTML = s.tests.length ? s.tests.map(function (t) { return "<tr><th scope='row'>" + esc(t.name) + "</th><td class='num'>" + fx(t.chi2, 3) + "</td><td class='num'>" + t.df + "</td><td class='num'>" + (t.p == null ? "—" : pfmt(t.p)) + "</td></tr>"; }).join("") : "<tr><td colspan='4'>Needs both degrees and power 1 in the set.</td></tr>";
      $("fp-testnote").textContent = s.rank === "fixed" ? "Deviance differences referred to chi-squared with 3, 2 and 1 degrees of freedom (each power searched counts as one), as in the closed test of Royston and Altman." :
        "With random effects the curves also differ in their variance parameters, so no p-value is given; choose fixed-effect ranking for the chi-squared tests.";
      $("fp-rank-body").innerHTML = s.ranked.map(function (m) { return "<tr" + (m === chosen ? " style='font-weight:600'" : "") + "><td class='num'>" + m.rank + "</td><td>" + esc(m.label) + (m.unstable ? " †" : "") + "</td><td class='num'>" + fx(m.deviance, 3) + "</td><td class='num'>" + fx(m.aic, 3) + "</td><td class='num'>" + fx(m.dAic, 3) + "</td><td>" + m.coef.map(function (b, i) { return sig(b, 4) + " (" + sig(m.se[i], 3) + ")"; }).join("; ") + "</td></tr>"; }).join("") +
        s.failed.map(function (m) { return "<tr><td class='num'>—</td><td>" + esc(m.label) + "</td><td colspan='4'>not fitted: " + esc(m.error) + "</td></tr>"; }).join("");
      var code = FP.rCode(studies, s, chosen.powers, method, pd, xref);
      $("fp-rcode").textContent = code;
      $("fp-out").hidden = false;
      var warn = [];
      var sn = FP.shiftNote(s); if (sn) warn.push(sn);
      if (s.excluded && s.excluded.length) warn.push("Excluded " + s.excluded.length + " stud" + (s.excluded.length > 1 ? "ies" : "y") + ": " + s.excluded.map(function (e) { return e.id + " (" + e.reason + ")"; }).join("; ") + ".");
      var unst = s.ranked.filter(function (m) { return m.unstable; });
      if (unst.length) warn.push("† " + unst.length + " curve" + (unst.length > 1 ? "s have" : " has") + " a likelihood that is numerically unstable at these powers (the slope at the reported maximum is not zero): " + (unst.length > 1 ? "their deviances are" : "its deviance is") + " approximate" + (unst.indexOf(chosen) >= 0 ? ", and the curve shown is one of them" : "") + ". Changing the scale usually helps.");
      if (s.failed.length) warn.push(s.failed.length + " curve" + (s.failed.length > 1 ? "s" : "") + " could not be fitted and " + (s.failed.length > 1 ? "are" : "is") + " listed at the end of the table.");
      if (pd.some(function (d) { return d > final.doseRange[1] || d < final.doseRange[0]; })) warn.push("Some requested doses lie outside the observed range; fractional polynomials can behave wildly there.");
      msg(warn.join(" "), "warn");
      last = { search: s, chosen: chosen, final: final, predictions: preds, xref: xref, code: code, csv: FP.csv(s, final, preds) };
    } catch (e) { msg(e && e.message ? e.message : String(e), "err"); }
  }
  function normCdf(z) { // Abramowitz-Stegun 26.2.17 is too coarse for p-values; use erfc by continued series
    var t = 1 / (1 + 0.5 * Math.abs(z) / Math.SQRT2 * 2 / 2), x = Math.abs(z) / Math.SQRT2;
    t = 1 / (1 + 0.5 * x);
    var er = t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
    return z >= 0 ? 1 - 0.5 * er : 0.5 * er;
  }
  function download(name, text, type) {
    var a = document.createElement("a"), url = URL.createObjectURL(new Blob([text], { type: type }));
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  $("fp-run").addEventListener("click", run);
  $("fp-csv").addEventListener("click", function () { if (last) download("fractional-polynomials.csv", last.csv, "text/csv"); });
  $("fp-rdl").addEventListener("click", function () { if (last) download("fractional-polynomials.R", last.code, "text/plain"); });
  $("fp-rshow").addEventListener("click", function () { var pre = $("fp-rcode"), show = pre.hidden; pre.hidden = !show; this.setAttribute("aria-expanded", String(show)); this.textContent = show ? "Hide R code" : "Show R code"; });
  // Results belong to the rows and settings they were computed from.
  ["f-data", "f-cov", "f-xref", "f-pdoses", "fp-degree", "fp-rank", "fp-method", "fp-choice", "fp-powers", "fp-shift", "fp-scale"].forEach(function (id) {
    var el = $(id); if (!el) return;
    el.addEventListener(el.tagName === "SELECT" ? "change" : "input", function () { if (last) { last = null; $("fp-out").hidden = true; msg("Settings or rows changed — press Fit fractional polynomials again.", "warn"); } });
  });
})();
