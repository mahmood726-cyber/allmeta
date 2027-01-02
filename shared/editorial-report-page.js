/* AlmEditorialReportPage: the same interactive editorial report for ANY Ahmadmeta page, made from what the page has
 * already drawn. The results panels are copied as they are on screen (tables, figures, notes), so every number in the
 * file is the page's own text, not a recomputation. Controls, scripts, links and event handlers are removed; figures keep
 * their colours (computed style copied inline). The file is offline, makes no network request (Content-Security-Policy
 * inside), carries the data as entered, the page's R script (if the page has an "R script" button) and provenance.
 *
 *   AlmEditorialReportPage.attach({ title, results: [selector|Element, ...], data: selector|function, rButton: selector, after: selector })
 *   AlmEditorialReportPage.buildDocument(spec) -> html   (spec.sections [{heading, html}], spec.data, spec.script, ...)
 * Needs shared/editorial-report.js loaded first (shares its style). */
(function (global) {
  "use strict";
  var ER = global.AlmEditorialReport || (typeof require !== "undefined" ? require("./editorial-report.js") : null);
  var esc = ER.esc;

  var INLINE = ["fill", "stroke", "stroke-width", "stroke-dasharray", "stroke-opacity", "fill-opacity", "opacity", "font-size", "font-family", "font-weight", "font-style", "text-anchor", "dominant-baseline"];
  function inlineSvgStyle(orig, clone) {
    var a = [orig].concat([].slice.call(orig.querySelectorAll("*"))), b = [clone].concat([].slice.call(clone.querySelectorAll("*")));
    for (var i = 0; i < a.length && i < b.length; i++) {
      var cs = global.getComputedStyle(a[i]), st = "";
      INLINE.forEach(function (p) { var v = cs.getPropertyValue(p); if (v && v !== "normal" && v !== "none" || (p === "fill" || p === "stroke") && v) st += p + ":" + v + ";"; });
      b[i].setAttribute("style", st);
      b[i].removeAttribute("class");
    }
  }
  var CONTROL_BARS = "#alm-csv-mount,#alm-hero-mount,#alm-axis-mount,#alm-plot-mount,#alm-plot-mount-more,#alm-newstudy,#alm-grade-push,#alm-flow-mount,.alm-flow-bar,.alm-csv,.alm-hero-bar,.alm-axis";
  // Copy a results element for the report: no controls, scripts, links, handlers or ids (ids would clash with the report's own).
  function cleanCopy(el) {
    var c = el.cloneNode(true);
    var os = el.querySelectorAll("svg"), cs = c.querySelectorAll("svg");
    for (var i = 0; i < os.length && i < cs.length; i++) inlineSvgStyle(os[i], cs[i]);
    // The upload box (with its table of example values), axis, plot-style and export bars are controls, not results.
    [].slice.call(c.querySelectorAll(CONTROL_BARS)).forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
    [].slice.call(c.querySelectorAll("fieldset,.actions,.field,label,.fpx-grid")).forEach(function (n) { if (n.querySelector("button,input,select,textarea") && !n.querySelector("table,svg,[aria-live],[role=status],output") && n.parentNode) n.parentNode.removeChild(n); });
    [].slice.call(c.querySelectorAll("script,style,link,iframe,object,embed,form,button,input,select,textarea,details>summary,canvas,[hidden],.sr-only,[aria-hidden='true']:not(svg)")).forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
    // Tables of an optional panel nobody has run hold headings only.
    [].slice.call(c.querySelectorAll("table")).forEach(function (n) { if (![].slice.call(n.querySelectorAll("td")).some(function (x) { return x.textContent.trim(); }) && n.parentNode) n.parentNode.removeChild(n); });
    [].slice.call(c.querySelectorAll("a")).forEach(function (a) { var t = c.ownerDocument.createTextNode(a.textContent); a.parentNode.replaceChild(t, a); });
    [c].concat([].slice.call(c.querySelectorAll("*"))).forEach(function (n) {
      [].slice.call(n.attributes).forEach(function (at) {
        var k = at.name.toLowerCase();
        if (k.indexOf("on") === 0 || k === "id" || k === "for" || k === "tabindex" || k === "href" || k === "xlink:href" || k === "src" || k === "name" || k === "target" || k === "list" || k === "aria-labelledby" || k === "aria-describedby" || k === "aria-controls") n.removeAttribute(at.name);
        else if (k === "style" && /url\s*\(|expression|@import/i.test(at.value)) n.removeAttribute(at.name);
        else if (k === "class" && n.namespaceURI === "http://www.w3.org/2000/svg") n.removeAttribute(at.name);
      });
    });
    return c;
  }
  // Run the page's own "R script" button with downloads intercepted, and return the text it would have saved.
  function captureDownload(btn) {
    return new Promise(function (resolve) {
      if (!btn) return resolve(null);
      var blobs = [], oc = URL.createObjectURL, ac = HTMLAnchorElement.prototype.click, done = false;
      function restore() { URL.createObjectURL = oc; HTMLAnchorElement.prototype.click = ac; }
      URL.createObjectURL = function (b) { blobs.push(b); return oc.call(URL, b); };
      HTMLAnchorElement.prototype.click = function () { if (this.download) { return; } return ac.call(this); };
      try { btn.click(); } catch (e) { /* fall through */ }
      setTimeout(function () {
        restore();
        if (done) return; done = true;
        var b = blobs[blobs.length - 1];
        if (!b || !b.text) return resolve(null);
        b.text().then(function (t) { resolve(t); }, function () { resolve(null); });
      }, 60);
    });
  }

  var PAGE_SCRIPT = '(function(){"use strict";var R=JSON.parse(document.getElementById("ahm-raw").textContent),S=document.getElementById("ahm-rscript");\n' +
    'function $(i){return document.getElementById(i)}\n' +
    'function dl(n,t,ty){var a=document.createElement("a");a.href=URL.createObjectURL(new Blob([t],{type:ty||"text/plain;charset=utf-8"}));a.download=n;document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},1500)}\n' +
    'function cell(x){x=String(x).replace(/\\s+/g," ").trim();if(/^[=+\\-@\\t\\r]/.test(x)&&!/^[-+]?[0-9.]+(e[-+]?[0-9]+)?$/i.test(x))x="\'"+x;return /[",\\n]/.test(x)?\'"\'+x.replace(/"/g,\'""\')+\'"\':x}\n' +
    'function val(t){var n=parseFloat(t.replace(/[\\u2212\\u2013]/g,"-").replace(/,/g,""));return isNaN(n)?null:n}\n' +
    'Array.prototype.forEach.call(document.querySelectorAll("table"),function(t,ti){var hs=t.querySelectorAll("thead th");Array.prototype.forEach.call(hs,function(h,ci){h.tabIndex=0;h.setAttribute("role","button");h.title="Click to sort";var dir=1;function sort(){var tb=t.tBodies[0];if(!tb)return;var rows=Array.prototype.slice.call(tb.rows);rows.sort(function(a,b){var x=(a.cells[ci]||{}).textContent||"",y=(b.cells[ci]||{}).textContent||"",nx=val(x),ny=val(y);if(nx!==null&&ny!==null)return dir*(nx-ny);return dir*x.localeCompare(y)});dir=-dir;rows.forEach(function(r){tb.appendChild(r)})}h.addEventListener("click",sort);h.addEventListener("keydown",function(e){if(e.key==="Enter"||e.key===" "){e.preventDefault();sort()}})});\n' +
    'var b=document.createElement("button");b.type="button";b.textContent="Download this table (.csv)";b.addEventListener("click",function(){var l=[];Array.prototype.forEach.call(t.rows,function(r){l.push(Array.prototype.map.call(r.cells,function(c){return cell(c.textContent)}).join(","))});dl("table-"+(ti+1)+".csv",l.join("\\n")+"\\n","text/csv;charset=utf-8")});var w=document.createElement("div");w.className="tools";w.appendChild(b);t.parentNode.parentNode.insertBefore(w,t.parentNode.nextSibling)});\n' +
    'Array.prototype.forEach.call(document.querySelectorAll(".fig svg"),function(s,i){if(!s.getAttribute("xmlns"))s.setAttribute("xmlns","http://www.w3.org/2000/svg");var b=document.createElement("button");b.type="button";b.textContent="Save figure (.svg)";b.addEventListener("click",function(){dl("figure-"+(i+1)+".svg",new XMLSerializer().serializeToString(s),"image/svg+xml")});var w=document.createElement("div");w.className="tools";w.appendChild(b);s.parentNode.appendChild(w)});\n' +
    'Array.prototype.forEach.call(document.querySelectorAll(".fig svg [role=img], .fig svg title"),function(){});\n' +
    'var d=$("ahm-dl-data");if(d)d.addEventListener("click",function(){dl("data-as-entered.txt",R)});var r=$("ahm-dl-r");if(r)r.addEventListener("click",function(){dl("analysis.R",S.textContent)});$("ahm-print").addEventListener("click",function(){print()});\n' +
    'if(window.crypto&&crypto.subtle){crypto.subtle.digest("SHA-256",new TextEncoder().encode(R)).then(function(h){var s=Array.prototype.map.call(new Uint8Array(h),function(b){return("0"+b.toString(16)).slice(-2)}).join("");$("ahm-hash").textContent=s;$("ahm-hash-ok").textContent=s===$("ahm-hash-want").textContent?"matches the value stored when the report was made":"DOES NOT match the value stored when the report was made"})}\n' +
    'document.documentElement.className="js"})();';

  var EXTRA_CSS = '.fig{background:#fff;color:#111;border:1px solid var(--rule);padding:.5rem;margin:1rem 0;overflow-x:auto}.fig svg{max-width:100%;height:auto}.sec table{margin:.6rem 0}.sec .note,.sec p.hint,.sec small{font-size:.82rem;color:var(--mut)}.sec th[role=button]{cursor:pointer}.sec th[role=button]:hover{text-decoration:underline}.sec ul,.sec ol{padding-left:1.2rem}.sec h3,.sec h4{font-size:1.05rem;margin:1.2rem 0 .3rem}.sec .stat{display:flex;justify-content:space-between;gap:1rem;border-bottom:1px solid var(--rule);padding:.25rem 0}.sec .stat .v{font-weight:600;text-align:right}';

  function buildDocument(c) {
    var bi = c.buildInfo || global.AlmBuildInfo || {}, raw = String(c.data || "").replace(/\r\n?/g, "\n"), o = [];
    var hash = c.dataHash || "";
    var csp = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";
    o.push('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="' + csp + '"><title>' + esc(c.title) + '</title><style>' + ER.CSS + EXTRA_CSS + '</style></head><body><main>');
    o.push('<div class="mast"><span>Ahmadmeta</span><span>Analysis report' + (bi.version ? " &middot; " + esc(bi.version) : "") + '</span></div>');
    o.push('<p class="kick">' + esc(c.kicker || "Meta-analysis") + '</p><h1>' + esc(c.title) + '</h1>');
    o.push('<p class="meta">' + (c.when ? esc(c.when) + ' &middot; ' : '') + 'Made in the reader\'s browser by Ahmadmeta, page &ldquo;' + esc(c.pageName || c.title) + '&rdquo;' + (bi.version ? ', version ' + esc(bi.version) : '') + '. The data stayed on the computer that made this file, which makes no network request. The tables and figures below are copied as they appeared on the page, so the numbers are the page\'s own.</p>');
    if (c.explorer) o.push(c.explorer.html);
    (c.sections || []).forEach(function (s) { o.push('<h2>' + esc(s.heading) + '</h2><div class="sec">' + s.html + '</div>'); });
    if (raw) o.push('<h2>Data as entered</h2><pre tabindex="0">' + esc(raw) + '</pre>');
    if (c.script) o.push('<h2>R script</h2><pre id="ahm-rscript" tabindex="0">' + esc(c.script) + '</pre>');
    else o.push('<h2>R script</h2><p class="note">This page did not provide an R script for this export. Use the page\'s own "Export R script" button.</p><pre id="ahm-rscript" hidden></pre>');
    o.push('<h2>Downloads</h2><div class="tools sans">' + (raw ? '<button type="button" id="ahm-dl-data">Data as entered</button>' : '') + (c.script ? '<button type="button" id="ahm-dl-r">R script</button>' : '') + '<button type="button" id="ahm-print">Print / save as PDF</button></div><p class="note">Buttons need JavaScript; with it off, everything is still readable on this page. Click a table heading to sort that table.</p>');
    o.push('<h2>Provenance</h2><p class="note">Made by Ahmadmeta' + (bi.version ? ' ' + esc(bi.version) : '') + (bi.sha && !/^0+$/.test(bi.sha) ? ', commit ' + esc(bi.sha) : '') + (bi.url ? ' (' + esc(bi.url) + ')' : '') + '. Automatic checks and wording are aids; they do not assess risk of bias or whether the studies are comparable.</p>');
    o.push('<p class="note">SHA-256 of the data as entered:<br><span class="stamp" id="ahm-hash">' + esc(hash) + '</span><br><span class="stamp">Stored when made: <span id="ahm-hash-want">' + esc(hash) + '</span></span> <span class="stamp" id="ahm-hash-ok"></span></p></main>');
    o.push('<script type="application/json" id="ahm-raw">' + ER.jsonSafe(raw) + '</script>');
    if (c.explorer) o.push('<script type="application/json" id="ahm-data">' + ER.jsonSafe(c.explorer.P) + '</script>');
    o.push('<script>' + PAGE_SCRIPT + '</script>' + (c.explorer ? '<script>' + ER.SCRIPT + '</script>' : '') + '</body></html>');
    return o.join("\n");
  }

  // Studies as the pages' shared bus holds them ({label, est, se}, est on the analysis scale) -> the Analyse-style explorer.
  function explorerFor(o) {
    var A = global.AlmAnalyse, Rp = global.AlmReport; if (!A || typeof o.studies !== "function") return null;
    try {
      var g = o.studies(); if (!g || !g.studies || g.studies.length < 2) return null;
      var fx = { type: "effect", measure: g.measure, scale: g.scale || "identity", dropped: [], studies: g.studies.map(function (s, i) { return { label: String(s.label), yi: s.est, vi: s.se * s.se, row: i + 1, zero: false, doubleZero: false, group: null }; }) };
      var an = A.analyse(fx, {}), P = ER.payload({ fx: fx, an: an, A: A, measureName: g.measureName || g.measure });
      P.embedded = true; P.models[0].label = P.models[0].label.replace("(the analysis on the page)", "(default for this view)"); P.app = { name: "Ahmadmeta", page: o.title || "", version: (global.AlmBuildInfo || {}).version || "" };
      return { P: P, html: "<p class=\"note\">The plots below pool this page's per-study effects with a standard random-effects model (default) so you can explore them; the page's own estimates are in the tables further down.</p>" + ER.explorerHtml(P, Rp && Rp.forestSvg ? Rp.forestSvg(fx, an) : "") };
    } catch (e) { return null; }
  }
  function $$(x) { return typeof x === "string" ? global.document.querySelector(x) : x; }
  function sha256(text) {
    if (global.crypto && global.crypto.subtle && global.TextEncoder) return global.crypto.subtle.digest("SHA-256", new global.TextEncoder().encode(text)).then(function (b) { return [].map.call(new Uint8Array(b), function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""); }, function () { return ""; });
    return Promise.resolve("");
  }
  function download(text, name) { var u = URL.createObjectURL(new Blob([text], { type: "text/html;charset=utf-8" })), a = document.createElement("a"); a.href = u; a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(u); }, 1500); }

  // Default: the visible panels that hold a table or a figure, outermost first, skipping panels inside one already chosen.
  function autoSections() {
    var all = [].slice.call(global.document.querySelectorAll("main section, section.panel, .panel, .card")), out = [];
    all.forEach(function (e) {
      if (e.hidden || e.closest("[hidden]") || !e.querySelector("table,svg")) return;
      // A panel whose only table is the upload box's example, beside the data box, holds no result.
      if (e.querySelector("textarea") && ![].slice.call(e.querySelectorAll("table,svg")).some(function (x) { return !x.closest(CONTROL_BARS); })) {
        // ... except the result cards some pages draw in that panel: take only those.
        var w = e.querySelector("#stats-wrap"); if (w && w.textContent.trim()) out.push(w);
        return;
      }
      if (e.id === "editorial-dl" || /^(alm-(csv|axis|undo|plot|export)|hub-)/.test(e.id || "")) return;
      for (var i = 0; i < out.length; i++) if (out[i].contains(e)) return;
      out = out.filter(function (x) { return !e.contains(x); }); out.push(e);
    });
    return out;
  }
  function attach(o) {
    var d = global.document, btn = d.createElement("button"), note = d.createElement("span");
    btn.type = "button"; btn.id = "editorial-dl"; btn.className = "secondary"; btn.textContent = "Download interactive report (.html)";
    note.setAttribute("role", "status"); note.style.cssText = "margin-left:.5rem;font-size:.85rem";
    btn.addEventListener("click", function () {
      var rb = o.rButton ? $$(o.rButton) : null;
      // The page's own R-script button may re-run the analysis, so read it first and copy the panels afterwards.
      captureDownload(rb).then(function (script) {
        var els = (o.results && o.results.length ? o.results.map($$) : autoSections()).filter(function (e) { return e && !e.hidden; });
        if (!els.length) { note.textContent = "Nothing to export yet: run the analysis first."; return; }
        var secs = [];
        els.forEach(function (e) {
          var c = cleanCopy(e);
          if (!(o.results && o.results.length) && !c.querySelector("table,svg,.stat")) return;
          var head = c.querySelector("h2,h3"), title = head ? head.textContent : (e.getAttribute("aria-label") || "Results");
          if (head && head.parentNode) head.parentNode.removeChild(head);
          [].slice.call(c.querySelectorAll("svg")).forEach(function (sv) { var w = d.createElement("div"); w.className = "fig"; sv.parentNode.replaceChild(w, sv); w.appendChild(sv); });
          secs.push({ heading: title, html: c.innerHTML });
        });
        var dataText = typeof o.data === "function" ? o.data() : ($$(o.data) ? $$(o.data).value : "");
        sha256(String(dataText || "").replace(/\r\n?/g, "\n")).then(function (hash) {
          var html = buildDocument({ explorer: explorerFor(o), title: o.title || d.title, pageName: o.title || d.title, kicker: o.kicker, sections: secs, data: dataText, script: script, dataHash: hash, buildInfo: global.AlmBuildInfo, when: new Date().toISOString().slice(0, 10) });
          download(html, (o.file || "analysis-report") + ".html");
          note.textContent = "Report written: one offline file with the page's tables and figures, your data and the R script. Keep it with your paper's data (for example on Zenodo).";
        });
      });
    });
    var host = o.after ? $$(o.after) : null;
    if (host && host.parentNode) { host.parentNode.insertBefore(btn, host.nextSibling); btn.parentNode.insertBefore(note, btn.nextSibling); }
    else { var m = $$(o.mount) || d.querySelector("main") || d.body; m.insertBefore(note, m.firstChild); m.insertBefore(btn, m.firstChild); }
    return btn;
  }
  var api = { attach: attach, buildDocument: buildDocument, cleanCopy: cleanCopy, captureDownload: captureDownload };
  global.AlmEditorialReportPage = api;
  // Pages can attach without an inline script: <script src=... data-title data-data data-rbutton data-file>.
  var cur = global.document && global.document.currentScript;
  if (cur && cur.getAttribute("data-title")) {
    var go = function () { attach({ studies: cur.getAttribute("data-studies") ? function () { var f = global[cur.getAttribute("data-studies")]; var m = cur.getAttribute("data-measure") ? global.document.querySelector(cur.getAttribute("data-measure")) : null, mv = m ? m.value : cur.getAttribute("data-measure-label") || "effect"; return f ? { studies: f(), measure: mv, scale: cur.getAttribute("data-scale") || (/^(OR|RR|HR|IRR)$/.test(mv) ? "log" : "identity") } : null; } : null, title: cur.getAttribute("data-title"), data: cur.getAttribute("data-data"), rButton: cur.getAttribute("data-rbutton") || null, after: cur.getAttribute("data-rbutton") || null, file: cur.getAttribute("data-file") || "analysis-report" }); };
    if (global.document.readyState === "loading") global.document.addEventListener("DOMContentLoaded", go); else go();
  }
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
