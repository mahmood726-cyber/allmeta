/* effect-size-converter/es-plus.js -- "From study data": one study's effect size and sampling variance from its raw
 * data, as metafor::escalc computes them with its defaults (vtype "LS"; add = 1/2, to = "only0", drop00 = FALSE),
 * with summary.escalc's Wald 95% limits and, for log/z scales, the back-transformed point and limits.
 *
 * Measures: OR, RR, RD, PETO (2x2 counts); IRR, IRD (events and person-time); MD, ROM (means, SDs, n);
 * COR, ZCOR (r, n). Independent of the conversion table above: it neither reads nor changes it.
 *
 * Refusals: every input escalc rejects or scores as NA/Inf is refused here. Three cases escalc does score are refused
 * on purpose and say so: a zero sampling variance (no Wald interval exists), a non-integer sample size for MD/ROM/COR/ZCOR,
 * and a 2x2 group with no participants (escalc scores it only after adding 1/2 to every cell).
 * Formulas follow the escalc documentation (Viechtbauer, metafor 5.2-1); validated against R (lane p20par).
 */
(function () {
  "use strict";

  var Z95 = 1.959963984540054;   // qnorm(0.975)

  var FAMILIES = {
    "2x2": { fields: [["ai", "Group 1 events (ai)"], ["bi", "Group 1 non-events (bi)"],
                      ["ci", "Group 2 events (ci)"], ["di", "Group 2 non-events (di)"]] },
    rate: { fields: [["x1i", "Group 1 events (x1i)"], ["t1i", "Group 1 person-time (t1i)"],
                     ["x2i", "Group 2 events (x2i)"], ["t2i", "Group 2 person-time (t2i)"]] },
    means: { fields: [["m1i", "Group 1 mean (m1i)"], ["sd1i", "Group 1 SD (sd1i)"], ["n1i", "Group 1 n (n1i)"],
                      ["m2i", "Group 2 mean (m2i)"], ["sd2i", "Group 2 SD (sd2i)"], ["n2i", "Group 2 n (n2i)"]] },
    cor: { fields: [["ri", "Correlation (ri)"], ["ni", "Sample size (ni)"]] },
  };
  var MEASURES = {
    OR:   { fam: "2x2",   label: "Log odds ratio",                  scale: "ln(OR)",  bt: "exp",  btScale: "OR" },
    RR:   { fam: "2x2",   label: "Log risk ratio",                  scale: "ln(RR)",  bt: "exp",  btScale: "RR" },
    RD:   { fam: "2x2",   label: "Risk difference",                 scale: "RD" },
    PETO: { fam: "2x2",   label: "Peto log odds ratio",             scale: "ln(OR) Peto", bt: "exp", btScale: "OR (Peto)" },
    IRR:  { fam: "rate",  label: "Log incidence rate ratio",        scale: "ln(IRR)", bt: "exp",  btScale: "IRR" },
    IRD:  { fam: "rate",  label: "Incidence rate difference",       scale: "IRD" },
    MD:   { fam: "means", label: "Mean difference (unequal variances, vtype LS)", scale: "MD" },
    ROM:  { fam: "means", label: "Log ratio of means (bias-corrected, Lajeunesse 2015)", scale: "ln(ROM)", bt: "exp",  btScale: "ROM" },
    COR:  { fam: "cor",   label: "Pearson correlation",             scale: "r" },
    ZCOR: { fam: "cor",   label: "Fisher r-to-z",                   scale: "z",       bt: "tanh", btScale: "r (from z)" },
  };

  function refuse(msg) { var e = new RangeError(msg); e.espRefusal = true; throw e; }

  // Core, testable without the DOM: inputs are numbers (NaN for blank). Returns { yi, vi, note } or throws RangeError.
  function compute(measure, v) {
    var M = MEASURES[measure];
    if (!M) refuse("Unknown measure.");
    var names = FAMILIES[M.fam].fields.map(function (f) { return f[0]; });
    names.forEach(function (n) { if (!Number.isFinite(v[n])) refuse("Enter a number for " + n + "."); });
    var yi, vi, note = "";
    if (M.fam === "2x2") {
      var a = v.ai, b = v.bi, c = v.ci, d = v.di;
      if (a < 0 || b < 0 || c < 0 || d < 0) refuse("Counts must not be negative.");
      if (a + b === 0 || c + d === 0) refuse("Each group needs at least one participant (ai + bi > 0 and ci + di > 0).");
      if (a === 0 || b === 0 || c === 0 || d === 0) {
        a += 0.5; b += 0.5; c += 0.5; d += 0.5;
        note = "A zero cell: 1/2 was added to every cell of this table (escalc add = 1/2, to = \"only0\").";
      }
      var n1 = a + b, n2 = c + d, p1 = a / n1, p2 = c / n2;
      if (measure === "OR") { yi = Math.log((a / b) / (c / d)); vi = 1 / a + 1 / b + 1 / c + 1 / d; }
      else if (measure === "RR") { yi = Math.log(p1) - Math.log(p2); vi = 1 / a - 1 / n1 + 1 / c - 1 / n2; }
      else if (measure === "RD") { yi = p1 - p2; vi = p1 * (1 - p1) / n1 + p2 * (1 - p2) / n2; }
      else {
        var N = n1 + n2, m1 = a + c, m2 = b + d;
        var E = n1 * m1 / N, V = n1 * n2 * m1 * m2 / (N * N * (N - 1));
        yi = (a - E) / V; vi = 1 / V;
      }
    } else if (M.fam === "rate") {
      var x1 = v.x1i, t1 = v.t1i, x2 = v.x2i, t2 = v.t2i;
      if (x1 < 0 || x2 < 0) refuse("Event counts must not be negative.");
      if (!(t1 > 0 && t2 > 0)) refuse("Person-time must be greater than 0 in both groups.");
      if (x1 === 0 || x2 === 0) {
        x1 += 0.5; x2 += 0.5;
        note = "A zero count: 1/2 was added to both event counts (escalc add = 1/2, to = \"only0\").";
      }
      if (measure === "IRR") { yi = Math.log(x1 / t1) - Math.log(x2 / t2); vi = 1 / x1 + 1 / x2; }
      else { yi = x1 / t1 - x2 / t2; vi = x1 / (t1 * t1) + x2 / (t2 * t2); }
    } else if (M.fam === "means") {
      if (v.sd1i < 0 || v.sd2i < 0) refuse("Standard deviations must not be negative.");
      if (!(v.n1i > 0 && v.n2i > 0)) refuse("Group sizes must be greater than 0.");
      if (!(Number.isInteger(v.n1i) && Number.isInteger(v.n2i))) refuse("Group sizes must be whole numbers.");
      if (measure === "MD") {
        yi = v.m1i - v.m2i; vi = v.sd1i * v.sd1i / v.n1i + v.sd2i * v.sd2i / v.n2i;
      } else {
        if (v.m1i === 0 || v.m2i === 0 || (v.m1i > 0) !== (v.m2i > 0))
          refuse("The ratio of means needs two non-zero means of the same sign.");
        // escalc default correct = TRUE: Lajeunesse (2015, eq. 8) bias-corrected log ratio; LS variance.
        var w1 = v.sd1i * v.sd1i / (v.n1i * v.m1i * v.m1i), w2 = v.sd2i * v.sd2i / (v.n2i * v.m2i * v.m2i);
        yi = Math.log(v.m1i / v.m2i) + 0.5 * (w1 - w2);
        vi = w1 + w2;
      }
    } else {
      var r = v.ri, n = v.ni;
      if (r < -1 || r > 1) refuse("A correlation must lie between -1 and 1.");
      if (!(n > 0)) refuse("The sample size must be greater than 0.");
      if (!Number.isInteger(n)) refuse("The sample size must be a whole number.");
      if (n <= 3) refuse("The sample size must be at least 4 (escalc gives no variance for n <= 3).");
      if (r === 1 || r === -1) refuse("A correlation of exactly " + r + " has zero sampling variance (and an infinite z), so no interval exists.");
      if (measure === "COR") { yi = r; vi = (1 - r * r) * (1 - r * r) / (n - 1); }
      else { yi = Math.atanh(r); vi = 1 / (n - 3); }
    }
    if (!(Number.isFinite(yi) && Number.isFinite(vi))) refuse("These inputs give no finite estimate or variance.");
    if (!(vi > 0)) refuse("These inputs give a sampling variance of zero, so no standard error or interval exists.");
    var sei = Math.sqrt(vi), lb = yi - Z95 * sei, ub = yi + Z95 * sei;
    var out = { measure: measure, yi: yi, vi: vi, sei: sei, lb: lb, ub: ub, note: note };
    if (M.bt) {
      var f = M.bt === "exp" ? Math.exp : Math.tanh;
      out.bt = { yi: f(yi), lb: f(lb), ub: f(ub) };
    }
    return out;
  }

  function fmt(n) {   // same rule as the conversion table
    if (!Number.isFinite(n)) return "—";
    if (Math.abs(n) >= 1000 || (Math.abs(n) < 1e-3 && n !== 0)) return n.toExponential(2);
    return n.toFixed(3);
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (ch) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]; });
  }

  function el(id) { return document.getElementById(id); }

  function renderFields() {
    var M = MEASURES[el("esp-measure").value], box = el("esp-inputs");
    var keep = {};
    box.querySelectorAll("input").forEach(function (i) { keep[i.id] = i.value; });
    box.innerHTML = FAMILIES[M.fam].fields.map(function (f) {
      var id = "esp-" + f[0];
      return '<label><span class="lbl">' + esc(f[1]) + '</span><input id="' + id + '" type="number" step="any" value="' +
        esc(keep[id] != null ? keep[id] : "") + '"></label>';
    }).join("");
  }

  function readInputs(measure) {
    var v = {}, bad = [];
    FAMILIES[MEASURES[measure].fam].fields.forEach(function (f) {
      var e = el("esp-" + f[0]), s = e ? String(e.value).trim() : "";
      if (e && e.validity && e.validity.badInput) bad.push(f[0]);
      v[f[0]] = s === "" ? NaN : Number(s);
    });
    if (bad.length) refuse(bad.join(", ") + " is not a number: correct it or clear the field.");
    return v;
  }

  function show(res, inputs) {
    var M = MEASURES[res.measure];
    var cell = function (q, x) { return '<td data-q="' + q + '" data-value="' + String(x) + '">' + esc(fmt(x)) + '</td>'; };
    var rows = '<tr><td><code>' + esc(M.scale) + '</code></td>' + cell("yi", res.yi) + cell("sei", res.sei) + cell("vi", res.vi) +
      '<td>[' + '<span data-q="ci.lb" data-value="' + String(res.lb) + '">' + esc(fmt(res.lb)) + '</span>, ' +
      '<span data-q="ci.ub" data-value="' + String(res.ub) + '">' + esc(fmt(res.ub)) + '</span>]</td></tr>';
    if (res.bt) {
      rows += '<tr><td><code>' + esc(M.btScale) + '</code></td>' + cell("bt.yi", res.bt.yi) + '<td>—</td><td>—</td>' +
        '<td>[<span data-q="bt.lb" data-value="' + String(res.bt.lb) + '">' + esc(fmt(res.bt.lb)) + '</span>, ' +
        '<span data-q="bt.ub" data-value="' + String(res.bt.ub) + '">' + esc(fmt(res.bt.ub)) + '</span>]</td></tr>';
    }
    el("esp-body").innerHTML = rows;
    var msg = el("esp-msg");
    msg.className = "note";
    msg.innerHTML = "<strong>" + esc(M.label) + ":</strong> metafor::escalc(\"" + esc(res.measure) + "\") defaults; Wald 95% CI on the " +
      esc(M.scale) + " scale" + (res.bt ? ", back-transformed in the second row" : "") + "." + (res.note ? " " + esc(res.note) : "");
    window.__espResult = { measure: res.measure, inputs: inputs, yi: res.yi, vi: res.vi, sei: res.sei, lb: res.lb, ub: res.ub,
      bt: res.bt ? { yi: res.bt.yi, lb: res.bt.lb, ub: res.bt.ub } : null };
  }

  function run() {
    var measure = el("esp-measure").value, inputs = null;
    try {
      inputs = readInputs(measure);
      show(compute(measure, inputs), inputs);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      el("esp-body").innerHTML = "";
      window.__espResult = null;
      var msg = el("esp-msg");
      msg.className = "note err";
      msg.innerHTML = "<strong>Refused:</strong> " + esc(error.message);
    }
  }

  function init() {
    if (!el("esp-measure")) return;
    window.__espResult = null;
    el("esp-measure").addEventListener("change", function () {
      renderFields(); el("esp-body").innerHTML = ""; window.__espResult = null;
      var msg = el("esp-msg"); msg.className = ""; msg.textContent = "";
    });
    // A result -- or a refusal -- is never left beside inputs it was not computed from (self-review P1; review P2).
    el("esp-inputs").addEventListener("input", function () {
      if (!window.__espResult && !el("esp-body").innerHTML && !el("esp-msg").classList.contains("err")) return;
      el("esp-body").innerHTML = ""; window.__espResult = null;
      var msg = el("esp-msg"); msg.className = "note";
      msg.textContent = "Inputs changed: press Compute from study data to recompute.";
    });
    el("btn-esp").addEventListener("click", run);
    renderFields();
  }

  window.AlmEsPlus = { compute: compute, MEASURES: MEASURES, FAMILIES: FAMILIES };
  if (document.readyState !== "loading") init(); else document.addEventListener("DOMContentLoaded", init);
})();
