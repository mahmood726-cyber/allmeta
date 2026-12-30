/* shared/panel-kit.js - small DOM helpers shared by the 2026-12 integration panels (REML profile, effect-scale sizing,
 * two-sided / promising-zone SSR, design inconsistency, probabilistic bias, prior elicitation). Plain createElement and
 * textContent only: no innerHTML, so nothing typed or pasted by a user is ever parsed as markup.
 * Browser: window.AlmPanelKit. Licence: MIT. */
(function (global) {
  "use strict";
  function el(tag, text, attrs) {
    var n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (attrs) Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }
  // a labelled input: the label wraps the control so the accessible name is the visible text
  function field(label, id, value, opts) {
    opts = opts || {};
    var l = el("label", null, opts.labelAttrs), s = el("span", label + " ", { "class": "lbl" });
    var i = opts.select ? el("select", null, { id: id }) : el("input", null, { id: id, type: opts.type || "text" });
    if (opts.select) opts.select.forEach(function (o) { i.appendChild(el("option", o[1], { value: o[0] })); });
    if (!opts.select && opts.inputmode !== false) i.setAttribute("inputmode", opts.inputmode || "decimal");
    if (opts.attrs) Object.keys(opts.attrs).forEach(function (k) { i.setAttribute(k, opts.attrs[k]); });
    i.value = value; i.setAttribute("aria-label", label);
    l.appendChild(s); l.appendChild(i); return { label: l, input: i };
  }
  function num(text, name) {
    var t = String(text).trim();
    if (t === "") throw new Error(name + " is empty.");
    if (/,/.test(t) && !/^[-+]?\d+(\.\d+)?$/.test(t)) throw new Error(name + ": use decimal points and no thousands separators.");
    var v = Number(t);
    if (!isFinite(v)) throw new Error(name + " is not a number.");
    return v;
  }
  function numList(text, name) {
    var parts = String(text).split(/[\s,;]+/).filter(function (s) { return s !== ""; });
    if (!parts.length) throw new Error(name + " is empty.");
    return parts.map(function (p) { return num(p, name); });
  }
  function fmt(x, d) {
    if (x == null || !isFinite(x)) return "NA";
    d = d == null ? 4 : d; var a = Math.abs(x);
    if (a !== 0 && (a >= 1e6 || a < Math.pow(10, -d))) return x.toExponential(3);
    return x.toFixed(d);
  }
  // some pages give bare tables no cell padding, so neighbouring numbers touch; :where() has no weight, so a page's own rule wins
  function cellSpacing() {
    if (!document.head || document.getElementById("alm-pk-style")) return;
    document.head.appendChild(el("style", ":where(table[data-alm-pk]) :where(th,td){padding:.2rem .6rem}", { id: "alm-pk-style" }));
  }
  function table(caption, headers, rows, attrs) {
    cellSpacing();
    var wrap = el("div", null, { style: "overflow-x:auto", role: "region", tabindex: "0", "aria-label": caption });
    var t = el("table", null, attrs); t.setAttribute("data-alm-pk", ""); var cap = el("caption", caption); t.appendChild(cap);
    var th = el("tr"); headers.forEach(function (h) { th.appendChild(el("th", h, { scope: "col" })); });
    var thead = el("thead"); thead.appendChild(th); t.appendChild(thead);
    var tb = el("tbody");
    rows.forEach(function (r) { var tr = el("tr"); r.forEach(function (c, ci) { var td = ci === 0 && headers.length > 1 && /^[A-Za-z]/.test(String(c)) ? el("th", String(c), { scope: "row" }) : el("td", String(c)); tr.appendChild(td); }); tb.appendChild(tr); });
    t.appendChild(tb); wrap.appendChild(t); return wrap;
  }
  function download(name, text, mime) {
    var blob = new Blob([text], { type: mime || "text/plain" }), a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  }
  // R number literal with full precision, NA for non-finite
  function r17(x) { return typeof x === "number" && isFinite(x) ? String(Number(x.toPrecision(17))) : "NA"; }
  function rvec(a) { return "c(" + a.map(r17).join(", ") + ")"; }
  function rstr(s) { return JSON.stringify(String(s)); }
  var api = { el: el, field: field, num: num, numList: numList, fmt: fmt, table: table, download: download, r17: r17, rvec: rvec, rstr: rstr };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmPanelKit = api;
})(typeof window !== "undefined" ? window : globalThis);
