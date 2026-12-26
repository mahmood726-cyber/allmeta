(function (global) {
  'use strict';
  var VERSION = 'p23-transfer-1';
  function importCSV(text) {
    var lines = text.replace(/^\uFEFF/, '').split(/\r?\n/), output = [], header = false;
    lines.forEach(function (line, i) {
      if (/^\s*"?[+-]?\d+,\d+(?:[eE][+-]?\d+)?%?"?\s*;/.test(line)) throw new Error('CSV line ' + (i + 1) + ': score field uses a decimal comma; use a decimal point and comma-separated fields.');
    });
    lines.forEach(function (line, i) {
      if (!line.trim()) return;
      function fail(message) { throw new Error('CSV line ' + (i + 1) + ': ' + message); }
      if (!header && /^\s*\d+,\d+\s*$/.test(line)) fail('ambiguous decimal comma in score field; use decimal points. For numeric treatment names, add the score,treatment header or quote the name.');
      var fields = [], field = '', quoted = false, closed = false;
      for (var j = 0; j < line.length; j++) {
        var ch = line[j];
        if (quoted) {
          if (ch === '"' && line[j + 1] === '"') { field += '"'; j++; }
          else if (ch === '"') { quoted = false; closed = true; }
          else field += ch;
        } else if (ch === ',') { fields.push(field.trim()); field = ''; closed = false; }
        else if (ch === '"' && !field && !closed) quoted = true;
        else if (ch === '"' || (closed && ch.trim())) fail('malformed quote in field. Multiline fields are not supported.');
        else field += ch;
      }
      if (quoted) fail('unclosed quote in field. Multiline fields are not supported.');
      fields.push(field.trim());
      if (fields.length !== 2) fail('expected exactly two fields: score,treatment. Quote names containing commas.');
      if (!output.length && !header && /^(score|sucra|p-score)$/i.test(fields[0]) && /^treatment$/i.test(fields[1])) { header = true; return; }
      if (/\d,\d/.test(fields[0])) fail('score field uses a decimal comma; use a decimal point.');
      if (!fields[0]) fail('score field is empty.');
      var token = fields[0], numeric = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*%?$/.test(token) ? Number(token.replace(/\s*%$/, '')) : NaN;
      if (!isFinite(numeric) || numeric < 0 || numeric > 100 || (numeric === 0 && /[1-9]/.test(token.replace(/[eE].*$/, '')))) fail('score field must be a representable number from 0 to 1, or 0 to 100 for percentages.');
      if (!fields[1]) fail('treatment field is empty.');
      if (/[\t\r\n]/.test(fields.join(''))) fail('fields must not contain tabs or line breaks.');
      output.push(fields[0] + '\t' + fields[1]);
    });
    if (!output.length) throw new Error('CSV: no treatment rows found.');
    return output.join('\n');
  }
  async function bundle(raw, parsed, results, sourceCSV) {
    if (!results || parsed.errs.length || parsed.rows.length < 2) throw new Error('Compute valid inputs before exporting.');
    var payload = {
      schema: 'allmeta-poth-export-1', appVersion: VERSION,
      build: global.AlmBuildInfo || {version: 'unknown', sha: null},
      packageTarget: '0.3-0', rawInput: raw, sourceCSV: sourceCSV || null,
      inputs: parsed.rows.map(function (r) { return {line:r.line, token:r.tok, treatment:r.label, score:r.v}; }),
      settings: {inputScale:parsed.pct ? 'percent' : 'fraction', decimalMark:parsed.decimalMark || 'auto', formula:'centred at 0.5; clamped to [0,1]', displayDecimals:3, order:'descending score; stable ties', bands:{high:0.75, moderate:0.5}},
      results: results, warnings: parsed.warn.concat(Math.abs(results.meanSucra - 0.5) > 0.02 ? ['Mean score differs from 0.5; check inputs.'] : []),
      reference: {median:0.671, networks:267, source:'Existing page reference: doi:10.1002/sim.70176'},
      conventionWarning: 'R poth 0.3-0 uses an uncentred formula; off-centre inputs can differ. No package parity is asserted.'
    };
    if (!global.crypto && typeof crypto === 'undefined') throw new Error('SHA-256 unavailable. Use localhost or HTTPS to export.');
    var digest = await (global.crypto || crypto).subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(payload)));
    return {payload:payload, checksumAlgorithm:'SHA-256 over UTF-8 JSON.stringify(payload)', checksum:Array.from(new Uint8Array(digest)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('')};
  }
  function csv(record) {
    function quote(x) { return '"' + String(x).replace(/"/g, '""') + '"'; }
    // JSON in each value cell preserves types, labels and full precision, and prevents formula execution.
    return 'field,json_value\r\n' + Object.keys(record.payload).map(function (key) { return quote(key) + ',' + quote(JSON.stringify(record.payload[key])); }).concat([
      quote('checksumAlgorithm') + ',' + quote(JSON.stringify(record.checksumAlgorithm)),
      quote('checksum') + ',' + quote(JSON.stringify(record.checksum))
    ]).join('\r\n') + '\r\n';
  }
  function rScript(record) {
    var p = record.payload;
    return '# POTH package replay; no installation or network calls.\n' +
      '# App version: ' + p.appVersion + '\n# Export SHA-256: ' + record.checksum + '\n' +
      '# R uses the uncentred formula: off-centre scores can differ from the page.\n' +
      'if (!requireNamespace("poth", quietly = TRUE)) stop("Install poth 0.3-0 separately before running this script.")\n' +
      'if (as.character(packageVersion("poth")) != "0.3.0") stop("This replay targets poth 0.3-0 (R version string 0.3.0).")\n' +
      'scores <- c(' + p.inputs.map(function (r) { return String(r.score); }).join(', ') + ')\n' +
      'names(scores) <- c(' + p.inputs.map(function (r) { return JSON.stringify(r.treatment); }).join(', ') + ')\n' +
      'result <- poth::poth(x = scores)\nprint(result)\n' +
      '# Stored page result (reference, not a package parity assertion):\n' +
      'page_result <- c(' + Object.keys(p.results).map(function (k) { return k + ' = ' + p.results[k]; }).join(', ') + ')\n' +
      'print(page_result)\nsessionInfo()\n';
  }
  global.PothTransfer = {version:VERSION, importCSV:importCSV, bundle:bundle, csv:csv, rScript:rScript};
})(typeof window !== 'undefined' ? window : globalThis);
