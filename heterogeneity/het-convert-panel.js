/* heterogeneity/het-convert-panel.js -- H and I2, with intervals, from the summary values a published meta-analysis
 * reports: Cochran's Q, or I2, or the p-value of the heterogeneity test, together with the number of studies.
 *
 * R: heterometa::higgins(Q = , k = ), higgins(I2 = , k = ), higgins(pval = , k = ). The method is the test-based interval
 * of Higgins & Thompson (2002, Stat Med 21:1539-1558):
 *
 *   H = max(1, sqrt(Q/(k-1))),  I2 = (H^2 - 1)/H^2,  Q = (k-1)/(1 - I2),  Q = the chi-square(k-1) value with upper tail p
 *   SE(ln H) = (ln Q - ln(k-1)) / (2 (sqrt(2Q) - sqrt(2k-3)))            when Q > k
 *            = sqrt( (1/(2(k-2))) (1 - 1/(3(k-2)^2)) )                    when Q <= k (not defined for k = 2)
 *   limits of H = exp(ln H -+ z SE), not below 1; limits of I2 follow from those of H.
 *
 * tau2 cannot be recovered from these values (it needs the study weights); the panel says so.
 *
 * Where the page differs from the R function (each said in the notes file):
 *   - I2 is always entered in percent. higgins() reads a value up to 1 as a proportion and a value above 1 as percent
 *     (so 0.5% cannot be entered, and in a vector c(0.5, 50) the 0.5 is read as 0.5%), and fails for I2 = 1.
 *   - the confidence level is chosen from a list. higgins() reads conflevel = 0.95 as alpha = 0.95 and returns a 5%
 *     interval without a message.
 *   - I2 = 100% and p = 0 are refused with a reason (Q would be infinite); higgins() returns NA with unrelated warnings.
 *   - the p-value shown for Q is the upper tail computed directly, so it stays accurate when tiny.
 *
 * Pure numerics are exported for Node (module.exports) and the browser (window.AlmHetConvert); the DOM panel mounts only
 * in a browser page that has #hetconv-mount.
 */
(function (global) {
  "use strict";
  function fail(msg) { var e = new Error(msg); e.refusal = true; throw e; }

  // ---------------------------------------------------------------- distributions
  function lgammaHalf(a) {                                  // ln Gamma(a) for a = df/2, df a whole number: exact recursion
    var s = 0, x;
    if (Math.abs(a - Math.round(a)) < 1e-9) x = 1; else { x = 0.5; s = 0.5 * Math.log(Math.PI); }
    while (x < a - 1e-9) { s += Math.log(x); x += 1; }
    return s;
  }
  function pchisqUpper(q, df) {                             // P(chi-square(df) > q)
    if (!(q > 0)) return 1;
    if (q === Infinity) return 0;
    var a = df / 2, x = q / 2, lg = lgammaHalf(a), i;
    if (x < a + 1) { var sum = 1 / a, term = sum, ap = a; for (i = 0; i < 20000; i++) { ap += 1; term *= x / ap; sum += term; if (Math.abs(term) < Math.abs(sum) * 1e-17) break; } return 1 - sum * Math.exp(-x + a * Math.log(x) - lg); }
    var b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (i = 1; i < 20000; i++) { var an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; var del = d * c; h *= del; if (Math.abs(del - 1) < 1e-16) break; }
    return Math.exp(-x + a * Math.log(x) - lg) * h;
  }
  function logDensity(q, df) { var a = df / 2; return (a - 1) * Math.log(q) - q / 2 - a * Math.LN2 - lgammaHalf(a); }
  function pchisqLower(q, df) {                             // P(chi-square(df) <= q), accurate when tiny (series, no 1 - upper)
    if (!(q > 0)) return 0;
    var a = df / 2, x = q / 2;
    if (!(x < a + 1)) return 1 - pchisqUpper(q, df);
    var lg = lgammaHalf(a), sum = 1 / a, term = sum, ap = a, i;
    for (i = 0; i < 20000; i++) { ap += 1; term *= x / ap; sum += term; if (Math.abs(term) < Math.abs(sum) * 1e-17) break; }
    return sum * Math.exp(-x + a * Math.log(x) - lg);
  }
  function qchisqLower(L, df) {                             // the q with P(chi-square(df) <= q) = L, 0 < L < 0.5 (increasing in q)
    var lo = 0, hi = Math.max(1, df);
    while (pchisqLower(hi, df) < L) { lo = hi; hi *= 2; if (hi > 1e7) break; }
    var q = (lo + hi) / 2;
    for (var it = 0; it < 400; it++) {
      var f = pchisqLower(q, df) - L;
      if (f < 0) lo = q; else hi = q;
      var dens = Math.exp(logDensity(q, df)), next = dens > 0 ? q - f / dens : NaN;
      if (!(next > lo && next < hi)) next = (lo + hi) / 2;
      if (Math.abs(next - q) <= 4e-16 * q) { q = next; break; }
      q = next;
    }
    return q;
  }
  function qchisqUpper(p, df) {                             // the q with P(chi-square(df) > q) = p, 0 < p <= 1
    if (p >= 1) return 0;
    if (p > 0.5) return qchisqLower(1 - p, df);               // 1 - p is exact here, so a p-value just below 1 keeps its precision
    var lo = 0, hi = Math.max(1, df);
    while (pchisqUpper(hi, df) > p) { lo = hi; hi *= 2; if (hi > 1e7) break; }
    var q = (lo + hi) / 2;
    for (var it = 0; it < 400; it++) {
      var f = pchisqUpper(q, df) - p;                      // decreasing in q
      if (f > 0) lo = q; else hi = q;
      var dens = Math.exp(logDensity(q, df)), next = dens > 0 ? q + f / dens : NaN;
      if (!(next > lo && next < hi)) next = (lo + hi) / 2;
      if (Math.abs(next - q) <= 4e-16 * q) { q = next; break; }
      q = next;
    }
    return q;
  }
  function qnorm(p) {                                       // Wichura AS241, as R's qnorm
    var q = p - 0.5, r, v;
    if (Math.abs(q) <= 0.425) { r = 0.180625 - q * q;
      return q * (((((((r * 2509.0809287301226727 + 33430.575583588128105) * r + 67265.770927008700853) * r + 45921.953931549871457) * r + 13731.693765509461125) * r + 1971.5909503065514427) * r + 133.14166789178437745) * r + 3.387132872796366608) /
        (((((((r * 5226.495278852545925 + 28729.085735721942674) * r + 39307.89580009271061) * r + 21213.794301586595867) * r + 5394.1960214247511077) * r + 687.1870074920579083) * r + 42.313330701600911252) * r + 1); }
    r = q < 0 ? p : 1 - p; r = Math.sqrt(-Math.log(r));
    if (r <= 5) { r -= 1.6;
      v = (((((((r * 7.7454501427834140764e-4 + 0.0227238449892691845833) * r + 0.24178072517745061177) * r + 1.27045825245236838258) * r + 3.64784832476320460504) * r + 5.7694972214606914055) * r + 4.6303378461565452959) * r + 1.42343711074968357734) /
        (((((((r * 1.05075007164441684324e-9 + 5.475938084995344946e-4) * r + 0.0151986665636164571966) * r + 0.14810397642748007459) * r + 0.68976733498510000455) * r + 1.6763848301838038494) * r + 2.05319162663775882187) * r + 1);
    } else { r -= 5;
      v = (((((((r * 2.01033439929228813265e-7 + 2.71155556874348757815e-5) * r + 0.0012426609473880784386) * r + 0.026532189526576123093) * r + 0.29656057182850489123) * r + 1.7848265399172913358) * r + 5.4637849111641143699) * r + 6.6579046435011037772) /
        (((((((r * 2.04426310338993978564e-15 + 1.4215117583164458887e-7) * r + 1.8463183175100546818e-5) * r + 7.868691311456132591e-4) * r + 0.0148753612908506148525) * r + 0.13692988092273580531) * r + 0.59983464989369608) * r + 1); }
    return q < 0 ? -v : v;
  }

  // ---------------------------------------------------------------- the conversion
  function convert(o) {
    o = Object.assign({ level: 0.95 }, o || {});
    var k = o.k, given = ["Q", "I2", "p"].filter(function (n) { return o[n] !== undefined && o[n] !== null && o[n] !== ""; });
    if (!(typeof k === "number" && isFinite(k) && Math.floor(k) === k && k >= 2)) fail("The number of studies must be a whole number of at least 2.");
    if (given.length !== 1) fail("Give exactly one of Q, I² or the p-value.");
    if (!(o.level > 0 && o.level < 1)) fail("The confidence level must be between 0 and 1.");
    var df = k - 1, Q, from = given[0], v = o[from], notes = [];
    if (!(typeof v === "number") || v !== v) fail("The value entered is not a number.");
    if (from === "Q") { if (!(v >= 0) || !isFinite(v)) fail("Q must be 0 or more, and finite."); Q = v; }
    else if (from === "I2") {
      if (!(v >= 0 && v <= 100)) fail("I² must be between 0 and 100 percent.");
      if (v === 100) fail("I² = 100% would need an infinite Q; enter the reported Q or p-value instead.");
      Q = df / (1 - v / 100);
      if (v === 0) notes.push("A reported I² of 0% only says that Q was at most " + df + " (its degrees of freedom); Q = " + df + " is used, the largest value that fits.");
    } else {
      if (!(v > 0 && v <= 1)) fail(v === 0 ? "A p-value of exactly 0 would need an infinite Q; enter the smallest bound reported (for example 0.0001) and read the result as a lower bound." : "The p-value must be above 0 and at most 1.");
      Q = qchisqUpper(v, df);
    }
    var H = Math.max(1, Math.sqrt(Q / df)), z = qnorm(1 - (1 - o.level) / 2), se;
    if (Q > k) se = 0.5 * (Math.log(Q) - Math.log(df)) / (Math.sqrt(2 * Q) - Math.sqrt(2 * k - 3));
    else if (k > 2) se = Math.sqrt((1 / (2 * (k - 2))) * (1 - 1 / (3 * (k - 2) * (k - 2))));
    else { se = NaN; notes.push("With 2 studies and Q of 2 or less the method has no standard error, so no interval is given (R returns NA)."); }
    var lo = se === se ? Math.max(1, Math.exp(Math.log(H) - z * se)) : NaN, hi = se === se ? Math.max(1, Math.exp(Math.log(H) + z * se)) : NaN;
    var i2 = function (h) { return (h * h - 1) / (h * h); };
    if (Q < df) notes.push("Q is below its degrees of freedom: H is set to 1 and I² to 0, as usual.");
    notes.push("τ² cannot be recovered from these values: it also depends on the weights of the studies.");
    return { from: from, k: k, df: df, level: o.level, Q: Q, p: pchisqUpper(Q, df), H: H, Hlower: lo, Hupper: hi, I2: i2(H), I2lower: i2(lo), I2upper: i2(hi), seLnH: se, rule: Q > k ? "Q > k" : "Q <= k", notes: notes };
  }
  function r17(x) { return String(Number(x.toPrecision(17))); }
  function rCall(o) {
    var lev = o.level === undefined ? 0.95 : o.level, cl = Math.abs(lev - 0.95) < 1e-12 ? "" : ", conflevel = " + Number((lev * 100).toPrecision(12));
    var small = o.I2 !== undefined && o.I2 !== null && o.I2 !== "" && o.I2 <= 1 && o.I2 >= 0 && o.I2 < 100;   // higgins() would read this as a proportion
    var a = o.Q !== undefined && o.Q !== null && o.Q !== "" ? "Q = " + r17(o.Q) : small ? "Q = " + r17((o.k - 1) / (1 - o.I2 / 100)) : o.I2 !== undefined && o.I2 !== null && o.I2 !== "" ? "I2 = " + r17(o.I2) : "pval = " + r17(o.p);
    var note = small ? "   # the I2 of " + r17(o.I2) + "% is entered as the Q it implies, Q = (k - 1) / (1 - I2), because higgins() would read an I2 of 1 or less as a proportion" : "";
    return "library(heterometa)\nres <- higgins(" + a + ", k = " + o.k + cl + ")   # conflevel is in percent; a value of 1 or less is read as alpha" + "\nprint(res, type = \"both\")" + (note ? "\n" + note.trim() : "");
  }
  var api = { convert: convert, rCall: rCall, _pchisqUpper: pchisqUpper, _qchisqUpper: qchisqUpper, _qnorm: qnorm };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmHetConvert = api;
  if (typeof document === "undefined") return;

  // ---------------------------------------------------------------- DOM panel
  function el(tag, text, attrs) { var n = document.createElement(tag); if (text != null) n.textContent = text; if (attrs) Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); }); return n; }
  function fmt(x, d) { if (x == null || x !== x) return "not available"; if (!isFinite(x)) return x > 0 ? "infinite" : "-infinite"; return String(Number(x.toPrecision(d || 5))); }
  function mount() {
    var host = document.getElementById("hetconv-mount");
    if (!host || host.dataset.ready) return;
    host.dataset.ready = "1";
    var sec = el("section", null, { "class": "hetconv-panel", "data-alm-noautosave": "", "aria-labelledby": "hetconv-title", style: "margin-top:1rem;border-top:1px solid var(--border,#ccc);padding-top:0.6rem" });
    sec.append(el("h3", "H and I² with intervals from published summary values", { id: "hetconv-title", style: "margin:0 0 0.3rem" }));
    sec.append(el("p", "For a published meta-analysis that reports only Q, or I², or the p-value of the heterogeneity test. Gives H and I² with the test-based interval of Higgins and Thompson (2002), as R's heterometa::higgins. Independent of the studies entered above.", { "class": "hint", id: "hetconv-hint" }));
    function field(id, label, attrs) { var l = el("label", null, { style: "margin-right:0.6rem" }); l.append(el("span", label + " ", { "class": "lbl" })); var i = el(attrs.tag || "input", null, Object.assign({ id: id }, attrs.a || {})); l.append(i); sec.append(l); return i; }
    var kIn = field("hc-k", "Number of studies", { a: { type: "text", inputmode: "numeric", value: "13", style: "width:5rem", "aria-describedby": "hetconv-hint" } });
    var kind = field("hc-kind", "Reported value", { tag: "select", a: {} });
    [["Q", "Cochran's Q"], ["I2", "I² in percent"], ["p", "p-value of Q"]].forEach(function (o) { kind.append(el("option", o[1], { value: o[0] })); });
    var val = field("hc-value", "Value", { a: { type: "text", inputmode: "decimal", value: "152.233", style: "width:8rem" } });
    var lev = field("hc-level", "Interval", { tag: "select", a: {} });
    [["0.95", "95%"], ["0.9", "90%"], ["0.99", "99%"]].forEach(function (o) { lev.append(el("option", o[1], { value: o[0] })); });
    var runBtn = el("button", "Convert heterogeneity values", { type: "button", id: "hc-run" }), csvBtn = el("button", "Download conversion CSV", { type: "button", id: "hc-csv" });
    csvBtn.disabled = true; sec.append(runBtn, document.createTextNode(" "), csvBtn);
    var status = el("div", "Not calculated.", { id: "hc-status", role: "status", "aria-live": "polite", "class": "hint" }), out = el("div", null, { id: "hc-out" });
    sec.append(status, out); host.append(sec);
    var last = null, inputs = [kIn, kind, val, lev];
    function clear(msg) { last = null; out.replaceChildren(); csvBtn.disabled = true; status.textContent = msg; }
    function number(text, what) {
      var t = String(text).trim();
      if (t === "") fail(what + " is empty.");
      if (/,/.test(t)) fail(what + ": write decimals with a point (\"" + t + "\" has a comma).");
      if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t)) fail(what + " (\"" + t + "\") is not a number.");
      return Number(t);
    }
    function run() {
      var args, res;
      try {
        args = { k: number(kIn.value, "The number of studies"), level: Number(lev.value) }; args[kind.value] = number(val.value, "The value");
        res = convert(args);
      } catch (e) { clear(e.refusal ? "Not calculated: " + e.message : "Not calculated: unexpected error (" + e.message + ")."); return; }
      last = { args: args, res: res };
      var pct = Math.round(res.level * 100), table = el("table", null, { id: "hc-table", "class": "hc-table" }), wrap = el("div", null, { style: "overflow-x:auto" });
      table.append(el("caption", "Heterogeneity of a meta-analysis of " + res.k + " studies, from the reported " + (res.from === "Q" ? "Q" : res.from === "I2" ? "I²" : "p-value") + "."));
      var hr = el("tr"); ["Quantity", "Value", pct + "% interval"].forEach(function (h) { hr.append(el("th", h, { scope: "col" })); });
      var th = el("thead"); th.append(hr); table.append(th); var tb = el("tbody", null, { id: "hc-body" });
      function row(name, key, v, text, lo, hi, itext) { var tr = el("tr"); tr.append(el("th", name, { scope: "row" })); var td = el("td", text, { "data-key": key }); if (v === v) td.setAttribute("data-value", String(v)); tr.append(td);
        var ti = el("td", itext || "", { "data-key": key + ".ci" }); if (lo !== undefined && lo === lo) { ti.setAttribute("data-lower", String(lo)); ti.setAttribute("data-upper", String(hi)); } tr.append(ti); tb.append(tr); }
      row("Q", "Q", res.Q, fmt(res.Q, 6) + " on " + res.df + " degrees of freedom");
      row("p-value of Q", "p", res.p, res.p < 1e-4 ? res.p.toExponential(2) : res.p.toFixed(4));
      var none = res.seLnH !== res.seLnH;
      row("H", "H", res.H, fmt(res.H), res.Hlower, res.Hupper, none ? "not available" : fmt(res.Hlower) + " to " + fmt(res.Hupper));
      row("I²", "I2", res.I2, fmt(100 * res.I2, 4) + "%", res.I2lower, res.I2upper, none ? "not available" : fmt(100 * res.I2lower, 4) + "% to " + fmt(100 * res.I2upper, 4) + "%");
      table.append(tb); wrap.append(table);
      var notes = el("p", res.notes.join(" "), { "class": "hint", id: "hc-notes" });
      var det = el("details"), pre = el("pre", rCall(args), { id: "hc-rcall" }); det.append(el("summary", "R call"), pre);
      out.replaceChildren(wrap, notes, det); csvBtn.disabled = false;
      status.textContent = "Calculated from the reported " + (res.from === "Q" ? "Q" : res.from === "I2" ? "I²" : "p-value") + " for " + res.k + " studies.";
    }
    runBtn.addEventListener("click", run);
    csvBtn.addEventListener("click", function () {
      if (!last) return;
      var r = last.res, n = function (x) { return x === x && isFinite(x) ? String(x) : "NA"; };
      var lines = ["quantity,value,ci_lower,ci_upper", "k," + r.k + ",,", "confidence_level," + r.level + ",,", "entered," + r.from + ",,", "Q," + n(r.Q) + ",,", "df," + r.df + ",,", "p_value," + n(r.p) + ",,",
        "H," + n(r.H) + "," + n(r.Hlower) + "," + n(r.Hupper), "I2," + n(r.I2) + "," + n(r.I2lower) + "," + n(r.I2upper), "se_ln_H," + n(r.seLnH) + ",,"];
      var blob = new Blob([lines.join("\n") + "\n"], { type: "text/csv" }), a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "heterogeneity-conversion.csv"; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
    });
    inputs.forEach(function (c) { ["input", "change"].forEach(function (t) { c.addEventListener(t, function () { if (last || status.textContent !== "Not calculated.") clear("Not calculated."); }); }); });
    window.__almHetConvertLast = function () { return last; };
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
})(typeof window !== "undefined" ? window : globalThis);
