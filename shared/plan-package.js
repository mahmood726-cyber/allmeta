/* shared/plan-package.js -- AlmPlanPackage: everything a finished analysis plan leaves behind, in one .zip.
 *
 *   methodsText(plan, table, det, build)  the plan as a methods section, in the past tense, with what was changed and when
 *   resultsText(out)                      what each analysis found, in sentences; an analysis that failed is named
 *   report({ name, plan, table, det, out, script, build })   one HTML file: methods, results, figures, tables, R script
 *   figures(out)                          [{ name, title, svg }], colours written out so the file stands alone
 *   files(ctx)                            the text files of the package, by name
 *   zip(ctx)                              Promise of the .zip; adds a PNG of every figure in the browser
 * Only words and drawings the page already shows (shared/analysis-plan.js, shared/plan-figures.js); no number is made here. */
(function (global) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports;
  function P() { return global.AlmPlan || require("./analysis-plan.js"); }
  function F() { return global.AlmPlanFigures || require("./plan-figures.js"); }
  function esc(s) { return String(s === null || s === undefined ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function version(b) { return b && b.version ? "Ahmadmeta " + b.version + (b.shortSha ? " (build " + b.shortSha + ")" : "") : "Ahmadmeta"; }

  var PAST = { pool: "pooled", fit: "fitted", average: "averaged", compare: "compared" };
  function past(s) { return s.replace(/\bWe will (pool|fit|average|compare)\b/g, function (m, v) { return "We " + PAST[v]; }).replace(/^Also planned\. /, "Further analyses. "); }
  function methodsText(plan, table, det, build) { return P().protocolText(plan, table, det).map(past).concat("Software. The analyses were run in " + version(build) + ". The R script that repeats them is supplied."); }
  function exclusionsText(out) {
    var dropped = out.ctx && out.ctx.fx && out.ctx.fx.dropped || [];
    return dropped.length ? [dropped.length + (dropped.length === 1 ? " row was" : " rows were") + " excluded: " + dropped.map(function (r) { return r.label + " (row " + r.row + "): " + r.reason; }).join("; ")] : [];
  }
  function resultsText(out) {
    var L = exclusionsText(out); out.results.forEach(function (r) {
      if (r.error) { L.push(r.title + ". Not done: " + r.error); return; }
      var s = (r.say || []).concat(r.warn || []); L.push(r.title + ". " + (s.length ? s.join(" ") : "See the table in the report."));
    });
    if (out.overview && out.overview.total) L.splice(1, 0, "Overview. " + out.overview.say.join(" ")); return L;
  }
  function alone(svg) { // a drawing without the page's colours, font and stretching
    var box = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
    return svg.replace(/var\(--[a-z-]+,\s*(#[0-9a-fA-F]+)\)/g, "$1").replace(/ style="[^"]*"/, box ? ' width="' + box[1] + '" height="' + box[2] + '" font-family="Arial, Helvetica, sans-serif"' : "");
  }
  function figures(out) {
    var L = []; function add(id, title, svg) { if (svg) L.push({ name: String(L.length + 1).padStart(2, "0") + "-" + id.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40), id: id, title: title, svg: alone(svg) }); }
    out.results.forEach(function (r) { var s = null; if (!r.error) try { s = F().forResult(r, out); } catch (e) { s = null; } add(r.id, r.title, s); });
    if (out.overview && out.overview.total) add("overview", "Does the answer hold up?", F().overview(out)); return L;
  }
  function report(c) {
    var figs = {}, h = ['<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' + esc(c.name) + "</title>",
      "<style>body{font:16px/1.5 Georgia,serif;color:#15181d;background:#fff;max-width:46rem;margin:2rem auto;padding:0 1rem;overflow-wrap:anywhere}h1,h2,h3{font-family:Arial,sans-serif;line-height:1.25}.t{overflow-x:auto}table{border-collapse:collapse;font:13px Arial,sans-serif;margin:.5rem 0}td,th{border-bottom:1px solid #bbb;padding:.25rem .5rem;text-align:left}svg{max-width:100%;height:auto}pre{font:12px/1.4 Consolas,monospace;white-space:pre-wrap;border:1px solid #bbb;padding:.6rem}.w{border-left:3px solid #8a4513;padding-left:.6rem}</style></head><body>",
      "<h1>" + esc(c.name) + "</h1><h2>Methods</h2>"];
    (c.figs || figures(c.out)).forEach(function (f) { figs[f.id] = f; });
    methodsText(c.plan, c.table, c.det, c.build).forEach(function (s) { h.push("<p>" + esc(s) + "</p>"); });
    h.push("<h2>Results</h2>");
    exclusionsText(c.out).forEach(function (s) { h.push('<p class="w">' + esc(s) + "</p>"); });
    c.out.results.forEach(function (r) {
      h.push("<h3>" + esc(r.title) + (r.primary ? " (main analysis)" : "") + "</h3>"); if (r.error) { h.push('<p class="w">Not done: ' + esc(r.error) + "</p>"); return; }
      (r.say || []).forEach(function (s) { h.push("<p>" + esc(s) + "</p>"); }); (r.warn || []).forEach(function (s) { h.push('<p class="w">' + esc(s) + "</p>"); });
      if (figs[r.id]) h.push(figs[r.id].svg);
      if (r.head && r.rows && r.rows.length) h.push('<div class="t"><table><thead><tr>' + r.head.map(function (x) { return "<th>" + esc(x) + "</th>"; }).join("") + "</tr></thead><tbody>" + r.rows.map(function (q) { return "<tr>" + q.map(function (x) { return "<td>" + esc(x) + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>");
    });
    if (figs.overview) { h.push("<h3>Does the answer hold up?</h3>"); c.out.overview.say.forEach(function (s) { h.push("<p>" + esc(s) + "</p>"); }); h.push(figs.overview.svg); }
    h.push("<h2>R script</h2><pre>" + esc(c.script) + "</pre>"); if (c.rcheck) h.push("<h2>Check in R</h2><pre>" + esc(c.rcheck) + "</pre>"); h.push("</body></html>"); return h.join("\n");
  }
  function files(c) { // c: { name, text, plan, table, det, out, script, build, rcheck? }
    var figs = figures(c.out), f = {};
    f["README.txt"] = [c.name, "", "report.html               methods, results, figures, tables and R script in one page", "methods-and-results.txt   the same words, to paste into your paper", "figures/                  every figure as SVG and PNG", "analysis.R                repeats every analysis in R", "data.txt                  the data as you entered them (a line that starts with # says how the table was read)", "analysis-plan.json        the plan; load it in Analyse my data to use it again", c.rcheck ? "r-check.txt               the comparison with R that was run in the browser\n" : "",
      "The words cover the statistical analysis only. Add your search, selection of studies, data extraction, risk of bias and certainty of the evidence, and check that every sentence is true of your review."].join("\n") + "\n";
    f["report.html"] = report(Object.assign({ figs: figs }, c));
    f["methods-and-results.txt"] = "METHODS\n\n" + methodsText(c.plan, c.table, c.det, c.build).join("\n\n") + "\n\nRESULTS\n\n" + resultsText(c.out).join("\n\n") + "\n";
    figs.forEach(function (x) { f["figures/" + x.name + ".svg"] = x.svg; });
    f["analysis.R"] = c.script; f["data.txt"] = c.text; f["analysis-plan.json"] = P().save(c.plan); if (c.rcheck) f["r-check.txt"] = c.rcheck; return f;
  }
  function png(svg) { // three times the drawn size: about 300 dots per inch at 16 cm wide
    return new Promise(function (ok) {
      var u = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })), i = new Image(); function end(x) { URL.revokeObjectURL(u); ok(x); }
      i.onerror = function () { end(null); };
      i.onload = function () { try { var c = document.createElement("canvas"); c.width = i.naturalWidth * 3; c.height = i.naturalHeight * 3; var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0, c.width, c.height); c.toBlob(function (b) { if (!b) { end(null); return; } b.arrayBuffer().then(function (a) { end(new Uint8Array(a)); }); }, "image/png"); } catch (e) { end(null); } };
      i.src = u;
    });
  }
  function zip(c) {
    var f = files(c), svgs = Object.keys(f).filter(function (n) { return /\.svg$/.test(n); });
    return Promise.all(svgs.map(function (n) { return png(f[n]); })).then(function (b) { svgs.forEach(function (n, i) { if (b[i]) f[n.replace(/svg$/, "png")] = b[i]; }); return global.AlmBundle.zipStore(f); });
  }
  function fileName(title) { return String(title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "figure"; }
  // A table as CSV. Text that a spreadsheet would run as a formula gets an apostrophe in front.
  function csvCell(x) { x = x === null || x === undefined ? "" : String(x); if (/^[=+@\t\r]/.test(x) || (/^-/.test(x) && !isFinite(Number(x)))) x = "'" + x; return /[",\r\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; }
  function csv(head, rows) { return "\ufeff" + [head].concat(rows).map(function (r) { return r.map(csvCell).join(","); }).join("\r\n") + "\r\n"; }
  var api = { alone: alone, png: png, fileName: fileName, csv: csv, methodsText: methodsText, resultsText: resultsText, figures: figures, report: report, files: files, zip: zip };
  if (isNode) module.exports = api; else global.AlmPlanPackage = api;
})(typeof window !== "undefined" ? window : globalThis);
