/* Input/output conveniences only; all statistics remain in the unchanged engine. */
(function (global) {
  "use strict";
  var fields = ["scale", "est", "lo", "hi", "alpha"];
  var labels = {est:"Estimate", lo:"95% low", hi:"95% high", alpha:"Alpha"};
  function validate(values, line) {
    var out = {scale:values.scale};
    function fail(field, why) { throw new Error((line ? "Line " + line + ", " + field : labels[field] || field) + ": " + why); }
    if (!["ratio", "diff"].includes(out.scale)) fail("scale", "choose ratio or diff.");
    fields.slice(1).forEach(function (key) {
      var raw = String(values[key] == null ? "" : values[key]).trim();
      if (raw.includes(",")) fail(key, "decimal comma is not accepted; use a decimal point and no thousands separators.");
      if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw) || !Number.isFinite(Number(raw))) fail(key, "enter a finite number (no trailing text).");
      out[key] = Number(raw);
      if (out.scale === "ratio" && key !== "alpha" && !(out[key] > 0)) fail(key, "ratio values must be positive.");
    });
    if (!(out.hi > out.lo)) fail("hi", "must be greater than lo.");
    if (!(out.est >= out.lo && out.est <= out.hi)) fail("est", "must lie inside its 95% interval (lo <= est <= hi).");
    if (!(out.alpha > 0 && out.alpha < 0.5)) fail("alpha", "must be greater than 0 and less than 0.5.");
    return out;
  }
  function intervalWarning(values) {
    var transform = values.scale === "ratio" ? Math.log : function (x) { return x; };
    var lo = transform(values.lo), hi = transform(values.hi), est = transform(values.est);
    var half = hi / 2 - lo / 2, midpoint = lo / 2 + hi / 2;
    // Advisory threshold: displacement above 1% of the half-width, plus floating-point noise.
    // This is a declared display heuristic, not a statistical test or a refusal.
    var tolerance = Math.max(0.01 * half, 16 * Number.EPSILON * Math.max(Math.abs(lo), Math.abs(hi), Math.abs(est)));
    return Math.abs(est - midpoint) > tolerance
      ? "Estimate is not centred in its interval on the analysis scale. The normal symmetric-CI assumption may not hold; check the interval method or rounding. Results still use the full interval width."
      : "";
  }
  function parseCSV(text) {
    if (text.length > 65536) throw new Error("CSV exceeds the 64 KiB text limit.");
    var lines = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
    while (lines.length && !lines[lines.length-1].trim()) lines.pop();
    if (lines.length > 2) throw new Error("Line 3: single result import; multiple records are not supported.");
    if (lines.length !== 2) throw new Error("Line 2: supply one data record after the header.");
    var delimiter = lines[0].includes(";") ? ";" : lines[0].includes("\t") ? "\t" : ",";
    function row(line, n) {
      var result = [], value = "", quoted = false, closed = false;
      for (var i=0; i<line.length; i++) {
        var ch = line[i];
        if (quoted) {
          if (ch === '"') {
            if (line[i+1] === '"') { value += '"'; i++; } else {quoted = false; closed = true;}
          } else value += ch;
        } else if (ch === delimiter) {result.push(value.trim()); value=""; closed=false;}
        else if (ch === '"' && !value && !closed) quoted=true;
        else if (ch === '"' || (closed && ch.trim())) throw new Error("Line " + n + ": malformed CSV quoting.");
        else value += ch;
      }
      if (quoted) throw new Error("Line " + n + ": unclosed quote; multiline fields are not supported.");
      result.push(value.trim()); return result;
    }
    var header = row(lines[0], 1), data = row(lines[1], 2);
    if (header.length !== fields.length || fields.some(function (key) {return header.filter(function (h) {return h === key;}).length !== 1;}))
      throw new Error("Line 1: use each header exactly once: scale,est,lo,hi,alpha.");
    if (data.length !== header.length) throw new Error("Line 2: expected five fields; decimal comma is not accepted. Use decimal points.");
    var values = {}; header.forEach(function (key, i) {values[key] = data[i];});
    return validate(values, 2);
  }
  async function receipt(snapshot) {
    if (!snapshot || !snapshot.r) throw new Error("Analyse valid inputs before exporting.");
    var displayed = {};
    ["rz","rtau","rint","rlim","rps","statement"].forEach(function (id) {displayed[id] = document.getElementById(id).textContent;});
    var payload = JSON.parse(JSON.stringify({
      app:"reverse-bayes", interfaceVersion:"P26-io-1", build:global.AlmBuildInfo || {version:"unknown"},
      referencePackage:{name:"ReplicationSuccess", version:"1.3.3", verification:"reference manual only; package not executed for this export"},
      settings:{ciLevel:0.95, alternative:"two.sided", intrinsicType:"Held", alpha:snapshot.alpha},
      analysis:snapshot, displayed:displayed,
      provenance:"A zero build SHA denotes an unstamped checkout; checksum detects content changes, not authenticity."
    }, function (key, value) { return typeof value === "number" && !Number.isFinite(value) ? String(value) : value; }));
    if (!global.crypto || !global.crypto.subtle) throw new Error("SHA-256 unavailable: use HTTPS or localhost to export a verified receipt.");
    var digest = await global.crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(payload)));
    return {payload:payload, checksum:{algorithm:"SHA-256", scope:"UTF-8 JSON.stringify(payload), insertion order, no whitespace", value:Array.from(new Uint8Array(digest), function (b) {return b.toString(16).padStart(2,"0");}).join("")}};
  }
  function toCSV(value) {
    var rows = [["field","value"]];
    function visit(node, key) {
      if (node !== null && typeof node === "object") Object.keys(node).forEach(function (part) {visit(node[part], key ? key+"."+part : part);});
      else rows.push([key, node === null ? "null" : String(node)]);
    }
    visit(value, "");
    return rows.map(function (row) {return row.map(function (cell) {return '"' + cell.replace(/"/g, '""') + '"';}).join(",");}).join("\r\n")+"\r\n";
  }
  function download(text, name, type) {
    var url = URL.createObjectURL(new Blob([text], {type:type})), a = document.createElement("a");
    a.href=url; a.download=name; document.body.appendChild(a); a.click();
    setTimeout(function () {document.body.removeChild(a); URL.revokeObjectURL(url);}, 0);
  }
  global.RevBayesIO = {intervalWarning:intervalWarning, validate:validate, parseCSV:parseCSV, receipt:receipt, toCSV:toCSV};
  global.RevBayesIO.bind = function () {
    var $ = function (id) {return document.getElementById(id);};
    function fail(error) {
      global.RevBayesPage.refuse(error.message);
      $("io-status").textContent = error.message;
    }
    function importText(text) {
      try {
        var values = parseCSV(text);
        fields.forEach(function (key) {$(key).value = String(values[key]);});
        global.RevBayesPage.run();
        $("io-status").textContent = global._almLastRevBayes ? "Imported line 2 and analysed. Exports describe the result shown." : "Imported line 2; analysis refused. See the result message.";
      } catch (error) {fail(error);}
    }
    $("import-csv").addEventListener("click", function () {importText($("csv-input").value);});
    $("csv-file").addEventListener("change", async function () {
      var file = $("csv-file").files[0];
      if (!file) return;
      try {
        if (file.size > 65536) throw new Error("File exceeds the 64 KiB limit.");
        var text = await file.text();
        $("csv-input").value=text; importText(text);
      } catch(error) {fail(error);}
    });
    ["json","csv"].forEach(function (format) {
      $("export-"+format).addEventListener("click", async function () {
        try {
          var shown = global._almLastRevBayes, now;
          try { now = validate({scale:$("scale").value, est:$("est").value, lo:$("lo").value, hi:$("hi").value, alpha:$("alpha").value}); } catch (e) { now = null; }
          if (shown && (!now || fields.some(function (k) { return now[k] !== shown[k]; })))
            throw new Error("Inputs changed since the last Analyse. Press Analyse, then download.");
          var data = await receipt(shown);
          download(format === "json" ? JSON.stringify(data,null,2)+"\n" : toCSV(data), "reverse-bayes-results."+format, format === "json" ? "application/json" : "text/csv;charset=utf-8");
          $("io-status").textContent="Exported the displayed analysis with inputs, settings, versions and SHA-256.";
        } catch(error) {$("io-status").textContent=error.message;}
      });
    });
  };
})(typeof window !== "undefined" ? window : globalThis);
