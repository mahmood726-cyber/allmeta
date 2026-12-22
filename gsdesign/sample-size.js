/* gsdesign/sample-size.js — "Sample size" panel: sizes the design shown in the Boundaries table for an endpoint,
 * as gsDesign does with nNormal / nBinomial / nEvents followed by gsDesign(n.fix = ...).
 *
 * Engine: shared/gsd-sample-size.js (reuses the boundary engine shared/gsdesign.js). The panel is built into
 * #ss-mount and reads the design of the last "Compute boundaries" (window._almLastGSD, set by index.html run()).
 * A new design recomputes the panel's last sample size; editing a design input withdraws it (index.html calls
 * AlmGSDSampleSizePanel.withdraw()). R reference: gsdesign/tests/sample-size-reference.R (base R + mvtnorm) and
 * gsdesign/tests/sample-size-gsdesign-check.R (gsDesign, desktop R).
 */
(function (global) {
  "use strict";
  var doc = global.document, mount = doc && doc.getElementById("ss-mount");
  var S = global.AlmGSDSampleSize;
  if (!mount || !S) return;

  var FIELDS = {
    means: [["delta1", "Difference in means δ (experimental − control)", "0.5"], ["sd", "SD, control", "1"],
      ["sd2", "SD, experimental (blank = same as control)", ""], ["ratio", "Allocation ratio n(experimental) / n(control)", "1"]],
    binary: [["p1", "Event rate, group 1 (control) p₁", "0.3"], ["p2", "Event rate, group 2 (experimental) p₂", "0.2"],
      ["ratio", "Allocation ratio n₂ / n₁", "1"]],
    survival: [["hr", "Hazard ratio (experimental / control)", "0.7"], ["ratio", "Allocation ratio n(experimental) / n(control)", "1"]]
  };
  var LABEL = { means: "Continuous (difference in means) — gsDesign::nNormal",
    binary: "Binary (difference in proportions, superiority) — gsDesign::nBinomial",
    survival: "Time to event (hazard ratio; events) — gsDesign::nEvents" };

  function el(tag, attrs, text) {
    var e = doc.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text != null) e.textContent = text;
    return e;
  }
  function fmt(x, d) { return Number.isFinite(x) ? x.toFixed(d) : "—"; }

  var h2 = el("h2", { id: "ss-heading" }, "Sample size");
  mount.setAttribute("aria-labelledby", "ss-heading");
  mount.appendChild(h2);
  mount.appendChild(el("p", { "class": "foot" }, "Sizes the design shown in the Boundaries table for an endpoint, as gsDesign does: " +
    "the fixed-design sample size n.fix (nNormal, nBinomial or nEvents with the design's α per side and power), " +
    "then the group-sequential design scaled to it (gsDesign(n.fix = n.fix)): cumulative sample size at each look, " +
    "maximum, and expected sample size under H0 (no effect) and H1 (the effect entered)."));
  var lab = el("label"); lab.appendChild(el("span", { "class": "lbl" }, "Endpoint"));
  var sel = el("select", { "aria-label": "Endpoint" });
  Object.keys(LABEL).forEach(function (k) { sel.appendChild(el("option", { value: k }, LABEL[k])); });
  sel.value = "means";
  lab.appendChild(sel); mount.appendChild(lab);
  var fieldsBox = el("div", { "class": "row2" }); mount.appendChild(fieldsBox);
  var inputs = {};
  function buildFields() {
    fieldsBox.textContent = ""; inputs = {};
    (FIELDS[sel.value] || []).forEach(function (f) {
      var l = el("label"); l.appendChild(el("span", { "class": "lbl" }, f[1]));
      var i = el("input", { type: "text", inputmode: "decimal", "aria-label": f[1] }); i.value = f[2];
      i.addEventListener("input", endpointEdited);
      l.appendChild(i); fieldsBox.appendChild(l); inputs[f[0]] = i;
    });
  }
  var btn = el("button", { type: "button", "class": "primary" }, "Size this design"); mount.appendChild(btn);
  var status = el("p", { "class": "summary", "aria-live": "polite" }); mount.appendChild(status);
  var wrap = el("div", { "class": "tblwrap", style: "overflow-x:auto" }); mount.appendChild(wrap);
  var note = el("p", { "class": "foot" }); mount.appendChild(note);
  var lastEndpoint = null, lastResult = null;

  function clearOut(msg) { status.textContent = msg || ""; wrap.textContent = ""; note.textContent = ""; lastResult = null; }
  // The design changed (index.html designEdited): a shown sample size no longer describes it. The endpoint is kept,
  // so the next "Compute boundaries" sizes the new design for it.
  function withdraw() {
    if (lastResult) clearOut("The design changed: press Compute boundaries to size the new design.");
  }
  // An endpoint input changed: withdraw the result and forget the endpoint until "Size this design".
  function endpointEdited() {
    if (lastResult) clearOut("Inputs changed: press Size this design.");
    lastEndpoint = null;
  }
  function readEndpoint() {
    var e = { type: sel.value };
    Object.keys(inputs).forEach(function (k) {
      var t = String(inputs[k].value).trim();
      if (k === "sd2" && t === "") return;
      var v = Number(t);
      if (t === "" || !Number.isFinite(v)) throw new Error("\"" + (FIELDS[e.type].filter(function (f) { return f[0] === k; })[0][1]) + "\" must be a number (use a decimal point).");
      e[k] = v;
    });
    return e;
  }
  function render(r) {
    var surv = r.unit === "events", word = surv ? "events" : "N";
    wrap.textContent = "";
    var tbl = el("table"), thead = el("thead"), trh = el("tr"), tb = el("tbody");
    var heads = ["Look", "Info frac", surv ? "Cumulative events" : "Cumulative N", "Rounded up"];
    if (!surv) heads.push(r.endpoint === "binary" ? "Group 1" : "Control", r.endpoint === "binary" ? "Group 2" : "Experimental");
    heads.forEach(function (h) { trh.appendChild(el("th", { scope: "col" }, h)); });
    thead.appendChild(trh); tbl.appendChild(thead);
    r.nI.forEach(function (n, k) {
      var tr = el("tr");
      [String(k + 1), fmt(r.design.timing[k], 3), fmt(n, 2), String(Math.ceil(n - 1e-9))].forEach(function (v) { tr.appendChild(el("td", null, v)); });
      if (!surv) { tr.appendChild(el("td", null, fmt(r.perArm[k][0], 2))); tr.appendChild(el("td", null, fmt(r.perArm[k][1], 2))); }
      tb.appendChild(tr);
    });
    tbl.appendChild(tb); wrap.appendChild(tbl);
    status.textContent = "Fixed design " + word + " = " + fmt(r.nFix, 2) + "; group-sequential maximum " + word + " = " + fmt(r.nMax, 2) +
      " (" + Math.ceil(r.nMax - 1e-9) + " rounded up; " + fmt(r.inflation, 4) + " × fixed); expected " + word + " " + fmt(r.en[0], 1) +
      " under H0 and " + fmt(r.en[1], 1) + " under H1.";
    note.textContent = (surv ? "Events, not subjects: converting events to subjects needs accrual, follow-up and dropout (gsDesign::nSurv), which this page does not do. " :
      "Per-arm values are the cumulative N split by the allocation ratio; round each arm up as your protocol requires. ") +
      "Superiority only (no non-inferiority margin" + (r.endpoint === "binary" ? "; difference scale" : "") + "). Design as gsDesign test.type " + r.testType +
      ". The method is checked against R on reference scenarios (gsdesign/tests/sample-size-reference.R, sample-size-gsdesign-check.R).";
  }
  // Size the design on screen for endpoint e ({ type, ...parameters }); shows and returns the result (null if none).
  function compute(e) {
    var G = global._almLastGSD;
    if (!G || !G.opts) { clearOut("Compute boundaries first: the sample size is for the design shown in the Boundaries table."); return null; }
    var r;
    try { r = S.size(G.opts, e); }
    catch (err) {
      clearOut(""); var s = el("span", { "class": "err" }, "Cannot size this design: " + err.message); status.appendChild(s); return null;
    }
    lastEndpoint = e; lastResult = r; render(r);
    return r;
  }
  function onSize() {
    var e;
    try { e = readEndpoint(); }
    catch (err) { clearOut(""); status.appendChild(el("span", { "class": "err" }, "Check inputs: " + err.message)); return; }
    compute(e);
  }
  sel.addEventListener("change", function () { buildFields(); endpointEdited(); });
  btn.addEventListener("click", onSize);
  // "Compute boundaries" (index.html run(), registered earlier) has just replaced the design: re-size it for the
  // endpoint last sized, or withdraw the result when the page shows no design.
  var runBtn = doc.getElementById("run");
  if (runBtn) runBtn.addEventListener("click", function () {
    if (lastEndpoint) { var e = lastEndpoint; if (!compute(e)) lastEndpoint = null; }
    else if (status.textContent) clearOut(global._almLastGSD ? "Press Size this design to size the design shown." :
      "Compute boundaries first: the sample size is for the design shown in the Boundaries table.");
  });
  buildFields();
  global.AlmGSDSampleSizePanel = { compute: compute, withdraw: withdraw, current: function () { return lastResult; } };
})(typeof window !== "undefined" ? window : globalThis);
