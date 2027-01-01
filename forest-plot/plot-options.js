/* Forest plot options: a table of plot settings (in the spirit of the arguments of R meta::forest), the panel that
 * edits them, and presets. The page's buildSvg() reads window.AlmForestOpts.get(). With every option at its default
 * the plot is exactly the page's original plot. Axis values are entered as they are shown on the axis (ratios on
 * the exponentiated scale), not as logs.
 */
(function () {
  "use strict";
  var S = [];   // schema, in panel order
  function G(name, items) { S.push({ group: name, items: items }); }
  function o(key, label, type, def, extra) { var r = { key: key, label: label, type: type, def: def }; if (extra) for (var k in extra) r[k] = extra[k]; return r; }
  var YN = "bool";

  G("Axis", [
    o("axisMin", "Axis minimum (as shown)", "num", ""),
    o("axisMax", "Axis maximum (as shown)", "num", ""),
    o("axisTicks", "Tick positions (as shown, comma list; empty = automatic)", "text", ""),
    o("axisTickCount", "Approximate number of ticks", "num", 5, { min: 2, max: 20 }),
    o("axisTickDecimals", "Tick label decimals (empty = automatic)", "num", "", { min: 0, max: 8 }),
    o("axisLabelLeft", "Label under left side (e.g. Favours treatment)", "text", ""),
    o("axisLabelRight", "Label under right side (e.g. Favours control)", "text", ""),
    o("axisReverse", "Reverse the axis direction", YN, false),
    o("axisSymmetric", "Symmetric limits around the reference value", YN, false),
    o("axisTickAtNull", "Always put a tick at the reference value", YN, false),
    o("axisLabelEvery", "Label every n-th tick", "num", 1, { min: 1, max: 10 }),
    o("plotGapRight", "Extra gap between plot and columns (px)", "num", 0, { min: 0, max: 200 }),
    o("plotHeader", "Header above the plot (e.g. Odds ratio, random effects)", "text", ""),
    o("axisArrows", "Arrow where an interval runs past the axis limits", YN, false),
    o("axisShowLine", "Show axis line", YN, true),
    o("axisShowTicks", "Show tick marks and labels", YN, true),
    o("axisTickLen", "Tick length (px)", "num", 4, { min: 0, max: 20 }),
    o("axisFont", "Tick label font size", "num", 10, { min: 6, max: 24 }),
    o("axisTitleShow", "Show axis title", YN, true),
    o("axisTitleFont", "Axis title font size", "num", 11, { min: 6, max: 24 }),
    o("axisColor", "Axis colour", "color", "#15181d"),
    o("axisTitleBold", "Axis title in bold", YN, false),
    o("axisTitleColor", "Axis title colour", "color", "#15181d"),
    o("tickLabelColor", "Tick label colour", "color", "#5c6470"),
    o("plotFrame", "Frame around the plot area", YN, false),
    o("plotFill", "Shade the plot area", YN, false),
    o("plotFillColor", "Plot area shading colour", "color", "#f7f9fb"),
    o("refLabel", "Text above the reference line (e.g. No effect)", "text", ""),
    o("gridlines", "Vertical gridlines at ticks", YN, false),
    o("gridColor", "Gridline colour", "color", "#e3e6ea"),
    o("plotWidth", "Plot area width (px)", "num", 360, { min: 120, max: 1200 }),
    o("refShow", "Show reference (null) line", YN, true),
    o("refStyle", "Reference line style", "sel", "dashed", { opts: ["dashed", "dotted", "solid"] }),
    o("refColor", "Reference line colour", "color", "#7a8294"),
    o("refWidth", "Reference line width", "num", 1, { min: 0.5, max: 6, step: 0.5 })
  ]);
  G("Studies", [
    o("sortBy", "Order studies by", "sel", "input", { opts: ["input", "est-asc", "est-desc", "se-asc", "se-desc", "weight-desc", "weight-asc", "label"] }),
    o("rowHeight", "Row height (px)", "num", 22, { min: 12, max: 60 }),
    o("zebra", "Shade alternate rows", YN, false),
    o("zebraColor", "Shading colour", "color", "#f3f5f8"),
    o("rowSeparators", "Thin line between rows", YN, false),
    o("markerShow", "Show markers (off = intervals only)", YN, true),
    o("markerOutlineWidth", "Marker outline width", "num", 1, { min: 0.5, max: 5, step: 0.5 }),
    o("padRowsTop", "Blank rows above the studies", "num", 0, { min: 0, max: 10 }),
    o("padRowsBottom", "Blank rows between studies and pooled rows", "num", 0, { min: 0, max: 10 }),
    o("labelMaxChars", "Shorten study names to this many characters (empty = no)", "num", "", { min: 4, max: 80 }),
    o("labelAlign", "Study name alignment", "sel", "right", { opts: ["right", "left"] }),
    o("markerShape", "Marker shape", "sel", "square", { opts: ["square", "circle", "diamond", "triangle"] }),
    o("markerBy", "Marker size follows", "sel", "fixed", { opts: ["fixed", "random", "equal"] }),
    o("markerMin", "Smallest marker (px)", "num", 4, { min: 1, max: 40 }),
    o("markerMax", "Largest marker (px)", "num", 12, { min: 1, max: 60 }),
    o("markerColor", "Marker fill", "color", "#2c5e8a"),
    o("markerOutline", "Marker outline colour (empty = none)", "text", ""),
    o("ciColor", "Interval line colour", "color", "#15181d"),
    o("ciWidth", "Interval line width", "num", 1, { min: 0.5, max: 6, step: 0.5 }),
    o("ciCaps", "End caps on intervals", YN, false),
    o("ciCapSize", "End cap size (px)", "num", 4, { min: 1, max: 20 }),
    o("labelBold", "Study names in bold", YN, false),
    o("labelItalic", "Study names in italics", YN, false),
    o("labelSize", "Study name font size", "num", 12, { min: 6, max: 28 }),
    o("labelColor", "Study name colour", "color", "#15181d"),
    o("headerStudy", "Header of name column", "text", "Study"),
    o("headerBold", "Column headers in bold", YN, true),
    o("showOrder", "Number the studies (1, 2, 3 ...)", YN, false),
    o("markerOpacity", "Marker opacity (0.1 to 1)", "num", 1, { min: 0.1, max: 1, step: 0.1 }),
    o("ciOpacity", "Interval line opacity (0.1 to 1)", "num", 1, { min: 0.1, max: 1, step: 0.1 }),
    o("headerColor", "Column header colour", "color", "#5c6470"),
    o("headerSize", "Column header font size", "num", 11, { min: 6, max: 24 }),
    o("highlightSig", "Mark studies whose interval excludes the null (outlined marker)", YN, false),
    o("highlightColor", "Colour of those markers", "color", "#c0392b")
  ]);
  G("Columns", [
    o("showEst", "Estimate [CI] column", YN, true),
    o("headerEst", "Header of estimate column", "text", "Est [95% CI]"),
    o("ciFormat", "Interval format", "sel", "bracket", { opts: ["bracket", "paren", "to", "semicolon"] }),
    o("estDecimals", "Decimals of estimates (empty = automatic)", "num", "", { min: 0, max: 8 }),
    o("numSize", "Numbers font size", "num", 11, { min: 6, max: 28 }),
    o("numColor", "Numbers colour", "color", "#15181d"),
    o("showLower", "Lower limit column", YN, false),
    o("headerLower", "Header of lower limit column", "text", "Lower"),
    o("showUpper", "Upper limit column", YN, false),
    o("headerUpper", "Header of upper limit column", "text", "Upper"),
    o("showZ", "z-value column (against the null value; pooled: fixed-effect row only)", YN, false),
    o("headerZ", "Header of z-value column", "text", "z"),
    o("showP", "p-value column (against the null value; normal, two-sided; pooled: fixed-effect row only)", YN, false),
    o("headerP", "Header of p-value column", "text", "p"),
    o("pDecimals", "Decimals of p-values", "num", 3, { min: 1, max: 6 }),
    o("decimalMark", "Decimal mark", "sel", ".", { opts: [".", ","] }),
    o("minusStyle", "Minus sign", "sel", "hyphen", { opts: ["hyphen", "minus"] }),
    o("headerLine", "Line under the column headers", YN, false),
    o("headerLineColor", "Header line colour", "color", "#7a8294"),
    o("showWeight", "Weight (%) column", YN, false),
    o("weightModel", "Weights shown", "sel", "random", { opts: ["random", "fixed"] }),
    o("headerWeight", "Header of weight column", "text", "Weight"),
    o("weightDecimals", "Decimals of weights", "num", 1, { min: 0, max: 4 }),
    o("showSE", "Standard error column", YN, false),
    o("headerSE", "Header of standard error column", "text", "SE"),
    o("seDecimals", "Decimals of standard errors", "num", 3, { min: 0, max: 8 }),
    o("colGap", "Extra gap between columns (px)", "num", 0, { min: 0, max: 80 }),
    o("leftPad", "Extra room left of the names (px)", "num", 0, { min: 0, max: 300 })
  ]);
  G("Pooled results", [
    o("showFE", "Fixed-effect diamond", YN, true),
    o("showRE", "Random-effects diamond", YN, true),
    o("showPI", "Prediction interval", YN, true),
    o("labelFE", "Fixed-effect label", "text", "FE (IV)"),
    o("labelRE", "Random-effects label", "text", ""),
    o("labelPI", "Prediction interval label", "text", ""),
    o("colorFE", "Fixed-effect colour", "color", "#b05a1c"),
    o("colorRE", "Random-effects colour", "color", "#2c5e8a"),
    o("colorPI", "Prediction interval colour", "color", "#2c5e8a"),
    o("diamondHalf", "Diamond half-height (px)", "num", 6, { min: 2, max: 30 }),
    o("pooledGap", "Gap between pooled rows (px)", "num", 18, { min: 10, max: 60 }),
    o("pooledBold", "Pooled labels in bold", YN, true),
    o("pooledLine", "Dashed line down from the random-effects estimate", YN, false),
    o("piStyle", "Prediction interval style", "sel", "dashed", { opts: ["dashed", "solid", "diamond"] }),
    o("pooledShowK", "Add (k=...) to the pooled labels", YN, false),
    o("pooledSeparator", "Line above the pooled rows", YN, false),
    o("pooledLabelSize", "Pooled label font size", "num", 12, { min: 6, max: 28 }),
    o("diamondOpacity", "Diamond opacity (0.1 to 1)", "num", 1, { min: 0.1, max: 1, step: 0.1 }),
    o("diamondOutlineColor", "Diamond outline colour (empty = same as fill)", "text", ""),
    o("piWidth", "Prediction interval line width", "num", 1.5, { min: 0.5, max: 6, step: 0.5 })
  ]);
  G("Subgroups and extra columns (header: label, est, se, subgroup, ...)", [
    o("subgroupShow", "Show subgroup rows when the input has a subgroup column", YN, true),
    o("subgroupMethod", "\u03c4\u00b2 estimator inside subgroups (as meta method.tau)", "sel", "PM", { opts: ["PM", "DL", "REML", "ML", "EB", "HE", "HS", "SJ"] }),
    o("subgroupTau", "\u03c4\u00b2 across subgroups", "sel", "separate", { opts: ["separate", "common"] }),
    o("subgroupCI", "Subgroup interval (HK-se: Hartung-Knapp with its SE never below the classic one, as in the overall row; HK: without that floor; classic: Wald)", "sel", "HK-se", { opts: ["HK-se", "HK", "classic"] }),
    o("subgroupHeadings", "Subgroup heading rows", YN, true),
    o("subgroupOrder", "Order of subgroups", "sel", "input", { opts: ["input", "alpha"] }),
    o("subgroupTest", "Test for subgroup differences under the plot", YN, true),
    o("subgroupShowTau2", "Show \u03c4\u00b2 in subgroup rows", YN, false),
    o("labelSub", "Subgroup pooled row label", "text", "Subtotal (RE)"),
    o("userCols", "Show extra input columns (every column named after se)", YN, true),
    o("userColWidth", "Width of each extra column (px)", "num", 90, { min: 40, max: 400 })
  ]);
  G("Heterogeneity text", [
    o("hetShow", "Show heterogeneity line", YN, true),
    o("hetQ", "Q", YN, true),
    o("hetI2", "I\u00b2", YN, true),
    o("hetTau2", "\u03c4\u00b2", YN, true),
    o("hetK", "k", YN, true),
    o("hetDecimalsQ", "Decimals of Q", "num", 2, { min: 0, max: 6 }),
    o("hetDecimalsI2", "Decimals of I\u00b2", "num", 1, { min: 0, max: 4 }),
    o("hetDecimalsTau2", "Decimals of \u03c4\u00b2 (empty = automatic)", "num", "", { min: 0, max: 8 }),
    o("hetSize", "Font size", "num", 10, { min: 6, max: 24 }),
    o("hetAlign", "Alignment", "sel", "center", { opts: ["center", "left", "right"] }),
    o("hetColor", "Colour", "color", "#5c6470"),
    o("hetPrefix", "Text before the line (e.g. Heterogeneity:)", "text", ""),
    o("hetBold", "Bold", YN, false)
  ]);
  G("Title and text", [
    o("titleShow", "Show title", YN, true),
    o("titleSize", "Title font size", "num", 15, { min: 8, max: 40 }),
    o("titleBold", "Title in bold", YN, true),
    o("titleAlign", "Title alignment", "sel", "center", { opts: ["center", "left"] }),
    o("titleColor", "Title colour", "color", "#15181d"),
    o("subtitle", "Subtitle", "text", ""),
    o("subtitleSize", "Subtitle font size", "num", 12, { min: 6, max: 28 }),
    o("footnote", "Footnote under the plot", "text", ""),
    o("footnoteSize", "Footnote font size", "num", 10, { min: 6, max: 24 }),
    o("fontFamily", "Font", "sel", "system-ui, sans-serif", { opts: ["system-ui, sans-serif", "Arial, Helvetica, sans-serif", "Georgia, serif", "'Times New Roman', Times, serif", "'Courier New', monospace"] }),
    o("transparentBg", "Transparent background", YN, false),
    o("figureScale", "Figure size factor (1 = as drawn)", "num", 1, { min: 0.3, max: 4, step: 0.1 }),
    o("background", "Background colour", "color", "#ffffff"),
    o("marginTop", "Top margin (px)", "num", 80, { min: 40, max: 200 }),
    o("marginBottom", "Bottom margin (px)", "num", 110, { min: 60, max: 300 }),
    o("marginRight", "Right margin (px)", "num", 180, { min: 40, max: 500 }),
    o("subtitleColor", "Subtitle colour", "color", "#5c6470"),
    o("footnoteColor", "Footnote colour", "color", "#5c6470"),
    o("footnoteAlign", "Footnote alignment", "sel", "left", { opts: ["left", "center", "right"] }),
    o("pageBorder", "Border around the whole figure", YN, false),
    o("pageBorderColor", "Border colour", "color", "#cbd2d9")
  ]);

  var DEF = {}; S.forEach(function (g) { g.items.forEach(function (it) { DEF[it.key] = it.def; }); });

  var PRESETS = {
    "Ahmadmeta (default)": {},
    "RevMan 5": { markerColor: "#2e7d32", markerShape: "square", markerBy: "fixed", colorFE: "#000000", colorRE: "#000000", showFE: false, showPI: false, showWeight: true, ciFormat: "bracket", headerEst: "IV, Random, 95% CI", labelRE: "Total (95% CI, HKSJ)", refStyle: "solid", refColor: "#000000", ciColor: "#000000", gridlines: false, axisShowTicks: true, pooledLine: false },
    "JAMA": { markerColor: "#000000", markerShape: "square", colorFE: "#000000", colorRE: "#000000", colorPI: "#000000", ciColor: "#000000", refStyle: "solid", refColor: "#000000", fontFamily: "Arial, Helvetica, sans-serif", showWeight: true, titleBold: false, titleAlign: "left", ciFormat: "paren", showFE: false, labelRE: "Overall" },
    "BMJ": { markerColor: "#1d3f6e", markerShape: "square", colorFE: "#1d3f6e", colorRE: "#1d3f6e", colorPI: "#1d3f6e", ciColor: "#1d3f6e", refStyle: "solid", refColor: "#555555", fontFamily: "Arial, Helvetica, sans-serif", showWeight: true, ciFormat: "to", showFE: false, zebra: true, labelRE: "Pooled estimate" },
    "Black and white (print)": { markerColor: "#000000", colorFE: "#555555", colorRE: "#000000", colorPI: "#000000", ciColor: "#000000", refColor: "#000000", axisColor: "#000000", labelColor: "#000000", numColor: "#000000", hetColor: "#000000", fontFamily: "'Times New Roman', Times, serif" },
    "Caterpillar (sorted)": { sortBy: "est-asc", markerShape: "circle", markerBy: "equal", markerMin: 5, markerMax: 5, rowHeight: 16, showFE: false, showPI: false, zebra: true },
    "Compact": { rowHeight: 16, labelSize: 11, numSize: 10, marginTop: 56, marginBottom: 90, plotWidth: 300, marginRight: 150 }
  };

  var cur = JSON.parse(JSON.stringify(DEF));
  var listeners = [];
  function emit() { listeners.forEach(function (f) { try { f(cur); } catch (e) { /* a listener must not stop the others */ } }); }

  function num(v, d) { if (v === "" || v === null || v === undefined) return d; var n = Number(v); return Number.isFinite(n) ? n : d; }
  function coerce(it, v) {
    if (it.type === "bool") return v === true || v === "true" || v === 1;
    if (it.type === "num") {
      if (v === "" || v === null || v === undefined) return it.def === "" ? "" : it.def;
      var n = Number(v); if (!Number.isFinite(n)) return it.def;
      if (it.min != null && it.key !== "axisMin" && it.key !== "axisMax") n = Math.max(it.min, n);
      if (it.max != null && it.key !== "axisMin" && it.key !== "axisMax") n = Math.min(it.max, n);
      return n;
    }
    if (it.type === "sel") return it.opts.indexOf(String(v)) >= 0 ? String(v) : it.def;
    if (it.type === "color") return /^#[0-9a-fA-F]{6}$/.test(String(v)) ? String(v) : it.def;
    return v == null ? "" : String(v);
  }
  var BYKEY = {}; S.forEach(function (g) { g.items.forEach(function (it) { BYKEY[it.key] = it; }); });

  var api = {
    schema: S, defaults: DEF, presets: PRESETS,
    count: Object.keys(DEF).length,
    get: function () { return cur; },
    set: function (patch, silent) {
      Object.keys(patch || {}).forEach(function (k) { if (BYKEY[k]) cur[k] = coerce(BYKEY[k], patch[k]); });
      if (!silent) emit();
    },
    reset: function () { cur = JSON.parse(JSON.stringify(DEF)); emit(); },
    applyPreset: function (name) {
      if (!PRESETS[name]) return;
      cur = JSON.parse(JSON.stringify(DEF));
      Object.keys(PRESETS[name]).forEach(function (k) { cur[k] = coerce(BYKEY[k], PRESETS[name][k]); });
      emit();
    },
    onChange: function (f) { listeners.push(f); },
    // only the options that differ from the defaults (what a snapshot, a link or a JSON export stores)
    changed: function () { var r = {}; Object.keys(DEF).forEach(function (k) { if (cur[k] !== DEF[k]) r[k] = cur[k]; }); return r; },
    load: function (obj) { cur = JSON.parse(JSON.stringify(DEF)); api.set(obj || {}, true); emit(); },
    num: num,
    // parse "0.5, 1, 2" into finite numbers
    parseList: function (t) { return String(t || "").split(/[,;\s]+/).filter(function (t) { return t !== ""; }).map(Number).filter(function (n) { return Number.isFinite(n); }); }
  };
  window.AlmForestOpts = api;

  // ---- panel ----
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"); }
  api.mount = function (host) {
    if (!host) return;
    var h = ['<details id="fpx-panel" class="panel" data-alm-noautosave><summary><strong>Plot options</strong> (' + api.count + ' settings: axis, studies, columns, pooled rows, text, presets)</summary>'];
    h.push('<div class="row-2" style="margin:.5rem 0"><label><span class="lbl">Preset</span><select id="fpx-preset"><option value="">Choose a preset...</option>' +
      Object.keys(PRESETS).map(function (n) { return '<option>' + esc(n) + '</option>'; }).join("") + '</select></label>' +
      '<div style="align-self:end"><button type="button" id="fpx-reset">Reset all plot options</button></div></div>');
    S.forEach(function (g) {
      h.push('<details class="fpx-group" ' + (g.group === "Axis" ? "open" : "") + '><summary>' + esc(g.group) + '</summary><div class="fpx-grid">');
      g.items.forEach(function (it) {
        var id = "fpx-" + it.key, lab = esc(it.label), v = cur[it.key];
        if (it.type === "bool") h.push('<label class="fpx-chk"><input type="checkbox" id="' + id + '" data-k="' + it.key + '"' + (v ? " checked" : "") + '> ' + lab + '</label>');
        else if (it.type === "sel") h.push('<label><span class="lbl">' + lab + '</span><select id="' + id + '" data-k="' + it.key + '">' + it.opts.map(function (x) { return '<option' + (x === v ? " selected" : "") + '>' + esc(x) + '</option>'; }).join("") + '</select></label>');
        else if (it.type === "color") h.push('<label><span class="lbl">' + lab + '</span><input type="color" id="' + id + '" data-k="' + it.key + '" value="' + esc(v) + '"></label>');
        else if (it.type === "num") h.push('<label><span class="lbl">' + lab + '</span><input type="number" step="' + (it.step || "any") + '" id="' + id + '" data-k="' + it.key + '" value="' + esc(v) + '"></label>');
        else h.push('<label><span class="lbl">' + lab + '</span><input type="text" id="' + id + '" data-k="' + it.key + '" value="' + esc(v) + '"></label>');
      });
      h.push('</div></details>');
    });
    h.push('<p class="hint">Axis limits and tick positions are in the units shown on the axis (ratios when the axis scale is exponentiated). The downloads (SVG, PNG and the journal-ready files) show the plot with these settings.</p></details>');
    host.innerHTML = h.join("");
    var st = document.createElement("style");
    st.textContent = ".fpx-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:.4rem .8rem;margin:.4rem 0}.fpx-group{margin:.3rem 0}.fpx-group>summary{cursor:pointer;font-weight:600}.fpx-chk{display:flex;gap:.35rem;align-items:center}#fpx-panel input[type=color]{width:3rem;height:1.8rem;padding:0}";
    document.head.appendChild(st);
    host.addEventListener("input", function (e) { fromControl(e.target); });
    host.addEventListener("change", function (e) { fromControl(e.target); });
    function fromControl(t) {
      var k = t && t.getAttribute && t.getAttribute("data-k");
      if (!k) return;
      var patch = {}; patch[k] = t.type === "checkbox" ? t.checked : t.value;
      api.set(patch);
    }
    document.getElementById("fpx-preset").addEventListener("change", function (e) { if (e.target.value) { api.applyPreset(e.target.value); e.target.value = ""; sync(); } });
    document.getElementById("fpx-reset").addEventListener("click", function () { api.reset(); sync(); });
  };
  function sync() {
    S.forEach(function (g) { g.items.forEach(function (it) {
      var el = document.getElementById("fpx-" + it.key); if (!el) return;
      if (it.type === "bool") el.checked = !!cur[it.key]; else el.value = cur[it.key];
    }); });
  }
  api.sync = sync;
})();
