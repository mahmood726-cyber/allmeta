/* correlation-ma/conv-ui.js — <section id="alm-conv">: open a spreadsheet file (CSV, semicolon or tab
 * separated) into the data box, and turn reported t, F(1, df2) or d statistics into "label, r, n" rows.
 * Arithmetic in AlmCorrConv (conv-core.js), checked against psychmeta::convert_es.
 */
(function () {
  "use strict";
  var C = window.AlmCorrConv;
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function fmt(x) { return typeof x === "number" && isFinite(x) ? x.toFixed(4) : "—"; }
  function list(msgs) { return msgs.length ? "<ul>" + msgs.map(function (m) { return "<li>" + esc(m) + "</li>"; }).join("") + "</ul>" : ""; }
  function replaying() { return $("f-data").disabled || (window.__almCorrValidationBusy && window.__almCorrValidationBusy()); }
  function setData(text) {
    var box = $("f-data"); if (replaying()) return false;
    box.value = text;
    box.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }
  function fileLocked() {
    if (!replaying()) return false;
    $("alm-conv-filemsg").innerHTML = "<p>File not loaded while validation replay owns the studies. Please try again after validation finishes.</p>";
    return true;
  }
  var SEP = { ",": "comma", ";": "semicolon", "\t": "tab" };

  function loadFile(name, text) {
    if (fileLocked()) return;
    var note = $("alm-conv-filemsg");
    var p = C.parseTable(String(text).replace(/^﻿/, ""));
    var msgs = p.rejected.map(function (x) { return "Row " + x.row + " (" + x.text + "): " + x.reason + " — not loaded."; });
    if (!p.lines.length) {
      note.innerHTML = "<p><strong>Nothing loaded from " + esc(name) + "</strong>; the data box is unchanged.</p>" + list(msgs);
      return;
    }
    setData("# label, r, n (from " + name + ")\n" + p.lines.join("\n"));
    note.innerHTML = "<p><strong>Loaded " + p.lines.length + " row" + (p.lines.length === 1 ? "" : "s") + " from " + esc(name) + "</strong> (" + SEP[p.sep] + " separated, " +
      (p.header ? "columns found by name in the header row" : "no header row, so columns 1–3 were read as label, r, n") + "). This replaced the data box.</p>" + list(msgs);
  }

  function preview() {
    var host = $("alm-conv-out"), res = C.convertAll($("alm-conv-stats").value);
    if (!res.length) { host.innerHTML = ""; return res; }
    host.innerHTML = "<table class='plus-table' id='alm-conv-table'><caption>Converted as psychmeta <code>convert_es(output_es = \"r\")</code> does</caption>" +
      "<thead><tr><th scope='col'>Study</th><th scope='col'>Reported</th><th scope='col'>r</th><th scope='col'>n</th></tr></thead><tbody>" +
      res.map(function (x) {
        return x.error ? "<tr class='conv-bad'><th scope='row'>" + esc(x.label || x.text) + "</th><td colspan='3'>Not converted: " + esc(x.error) + ".</td></tr>"
          : "<tr><th scope='row'>" + esc(x.label) + "</th><td>" + esc(x.from) + (x.note ? "<br><small>" + esc(x.note) + "</small>" : "") + "</td><td>" + fmt(x.r) + "</td><td>" + x.n + "</td></tr>";
      }).join("") + "</tbody></table>" +
      (res.some(function (x) { return x.note; }) ? "<p class='note' id='alm-conv-dnote'>A study entered as d and the same study entered as its t statistic do not give the same r. From d the page uses r = d / √(d² + N²/(n1·n2)), as psychmeta does; from t it uses r = t / √(t² + df), which is the correlation of the outcome with group membership in the sample. The gap is largest in small studies and each row above shows both values. Enter t with its df when the paper reports it.</p>" : "");
    return res;
  }

  function mount() {
    var sec = $("alm-conv"); if (!sec || !C) return;
    sec.innerHTML = "<h3>Bring in studies from a file or from t, F or d</h3>" +
      "<p><label for='alm-conv-file'>Open a spreadsheet file (.csv, .tsv or .txt; saved from Excel, SPSS, R or Google Sheets): </label>" +
      "<input type='file' id='alm-conv-file' accept='.csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values'></p>" +
      "<p class='note'>A header row naming the columns (for example <code>study, r, n</code> or <code>author; ri; ni</code>) lets them come in any order; without one, the first three columns are read as label, r, n. Decimal commas are read when the file uses semicolons or tabs. Labels beginning with # are rejected because # marks a comment in the data box. The file is read in this browser and is not uploaded anywhere.</p>" +
      "<div id='alm-conv-filemsg' class='note' role='status'></div>" +
      "<label>Studies that report a test statistic instead of r, one per line:<br>" +
      "<code>label, t, 2.31, 48</code> (t and its df) · <code>label, F, 5.3, 48</code> (F(1, df2); write -5.3 for a negative relation) · <code>label, d, 0.45, 30, 32</code> (d with n1, n2) · <code>label, d, 0.45, 62</code> (d with total N; equal groups assumed)" +
      "<textarea id='alm-conv-stats' spellcheck='false' aria-label='Test statistics to convert' style='min-height:5rem'></textarea></label>" +
      "<div id='alm-conv-out'></div>" +
      "<p><button type='button' id='alm-conv-add'>Add converted rows to the studies</button> <span id='alm-conv-msg' role='status'></span></p>";
    $("alm-conv-file").addEventListener("change", function (e) {
      var f = e.target.files && e.target.files[0]; if (!f) return;
      if (fileLocked()) { e.target.value = ""; return; }
      var rd = new FileReader();
      rd.onload = function () { loadFile(f.name, rd.result); e.target.value = ""; };
      rd.onerror = function () { $("alm-conv-filemsg").textContent = "Could not read " + f.name + "."; };
      rd.readAsText(f);
    });
    $("alm-conv-stats").addEventListener("input", function () { preview(); $("alm-conv-msg").textContent = ""; });
    $("alm-conv-add").addEventListener("click", function () {
      var res = preview(), ok = res.filter(function (x) { return !x.error; }), bad = res.length - ok.length;
      if (!ok.length) { $("alm-conv-msg").textContent = "Nothing added: no line converted."; return; }
      var cur = $("f-data").value.replace(/\s+$/, "");
      if (!setData((cur ? cur + "\n" : "") + ok.map(function (x) { return x.line; }).join("\n"))) {
        $("alm-conv-msg").textContent = "Rows not added while validation replay owns the studies. Please try again after validation finishes.";
        return;
      }
      $("alm-conv-msg").textContent = "Added " + ok.length + " row" + (ok.length === 1 ? "" : "s") + " to the studies" + (bad ? "; " + bad + " line" + (bad === 1 ? " was" : "s were") + " not converted and left out." : ".");
    });
  }
  window.AlmCorrConvUI = { loadFile: loadFile };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
})();
