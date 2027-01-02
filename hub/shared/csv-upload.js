(function () {
  // Levenshtein distance <= 3 (early-exit) — used for fuzzy column matching.
  function _lev(a, b, max) {
    a = a.toLowerCase(); b = b.toLowerCase();
    if (a === b) return 0;
    var la = a.length, lb = b.length;
    if (Math.abs(la - lb) > max) return max + 1;
    var prev = Array.from({ length: lb + 1 }, function (_, i) { return i; });
    for (var i = 1; i <= la; i++) {
      var curr = [i];
      var rowMin = i;
      for (var j = 1; j <= lb; j++) {
        var cost = a[i - 1] === b[j - 1] ? 0 : 1;
        curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
        if (curr[j] < rowMin) rowMin = curr[j];
      }
      if (rowMin > max) return max + 1;
      prev = curr;
    }
    return prev[lb];
  }

  // Header comparison that ignores case and everything but letters and digits
  // ("SE_i", "se i" and a stray quote in 'se"' all read as "sei" / "se").
  function _norm(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, ''); }
  // Names that mean the same quantity. A number column accepts a near-miss header only
  // when both are names of one quantity ("se" or "SE" for "sei", "y" or "te" for "yi");
  // "vi" for "sei" is a different quantity (variance, not SE) and is refused.
  var _SAME = [
    ['se', 'sei', 'sete', 'stderr', 'standarderror'],
    ['v', 'vi', 'var', 'variance'],
    ['y', 'yi', 'te', 'es', 'est', 'estimate', 'effect', 'd', 'g', 'smd', 'md'],   // "es" = effect size; d, g, smd, md = named effect measures
    ['n', 'ni', 'size', 'samplesize'],
    ['sd', 'sdi'],
    ['p', 'pval', 'pvalue'],
    ['w', 'wi', 'weight'],
    ['lo', 'lower', 'lcl', 'cilb', 'cilo', 'cilower', 'cil'],
    ['hi', 'upper', 'ucl', 'ciub', 'cihi', 'ciupper', 'ciu'],
  ];
  // Headers that name a definite quantity of their own. As a near miss of a different number
  // column they are never fuzzy-mapped: refused when a plausible stand-in (_substitute: "vi" for
  // "sei", "p" for "yi", "sd" for "se"), otherwise kept as an extra column ("p" next to "ni").
  // Any other near miss ("es" for "yi", "yr" for "year", "tot" for "total") keeps the fuzzy map
  // with its warning, as before.
  var _KNOWN = ['p', 'pval', 'pvalue', 'sd', 'sdi', 'n', 'ni', 'df', 'z', 't', 'w', 'wi', 'weight',
    'lo', 'hi', 'lower', 'upper', 'lcl', 'ucl', 'cilb', 'ciub', 'ci', 'year', 'k', 'tau', 'tau2', 'i2', 'q'];
  function _knownQuantity(h) {
    h = _norm(h);
    return _KNOWN.indexOf(h) >= 0 || _SAME.some(function (g) { return g.indexOf(h) >= 0; });
  }
  function _sameQuantity(a, b) {
    a = _norm(a); b = _norm(b);
    if (a === b) return true;
    return _SAME.some(function (g) { return g.indexOf(a) >= 0 && g.indexOf(b) >= 0; });
  }
  // Two names that differ only by case, separators or a plural "s" ("YI" / "yi", "se_i" / "sei",
  // "year" / "years") are the same column name.
  function _sameName(a, b) {
    a = _norm(a); b = _norm(b);
    if (!a || !b) return false;
    if (a === b) return true;
    return (a.length >= 3 && a + 's' === b) || (b.length >= 3 && b + 's' === a);
  }
  // "yr" abbreviates "year" and "tot" "total": two or more characters, the same first one, all of
  // them in the longer name in the same order.
  function _abbreviates(h, target) {
    h = _norm(h); target = _norm(target);
    if (h.length < 2 || h.length >= target.length || h[0] !== target[0]) return false;
    var j = 0;
    for (var i = 0; i < target.length && j < h.length; i++) if (target[i] === h[j]) j++;
    return j === h.length;
  }
  // The quantities a page analyses as effects, their SEs or variances, and the headers that are
  // plausibly offered in their place. Only these are refused as a near miss: a variance or SE
  // name for an effect/SE/variance column of the other family ("vi" for "sei"), a p value for an
  // effect or SE ("p" for "yi"), an SD for an SE or variance ("sd" for "se"). Mapping them
  // analysed the wrong numbers behind a one-line warning.
  function _family(h) {
    h = _norm(h);
    if (_SAME[0].indexOf(h) >= 0) return 'se';
    if (_SAME[1].indexOf(h) >= 0) return 'var';
    if (_SAME[2].indexOf(h) >= 0) return 'eff';
    if (_SAME[5].indexOf(h) >= 0) return 'p';
    if (_SAME[4].indexOf(h) >= 0) return 'sd';
    return null;
  }
  function _substitute(h, target) {
    var fh = _family(h), ft = _family(target);
    if (!fh || !ft || fh === ft) return false;
    if (fh === 'se' || fh === 'var') return ft === 'eff' || ft === 'se' || ft === 'var';
    if (fh === 'p') return ft === 'eff' || ft === 'se';
    if (fh === 'sd') return ft === 'se' || ft === 'var';
    return false;
  }
  function _scaleHint(h, target) {
    var isVar = function (s) { return _SAME[1].indexOf(_norm(s)) >= 0; };
    var isSE = function (s) { return _SAME[0].indexOf(_norm(s)) >= 0; };
    if (isVar(h) && isSE(target)) return '"' + h + '" usually holds variances and "' + target + '" standard errors (SE = square root of the variance). ';
    if (isSE(h) && isVar(target)) return '"' + h + '" usually holds standard errors and "' + target + '" variances (variance = SE squared). ';
    return '';
  }

  // RFC-4180 parser. Handles quoted fields (embedded commas, newlines,
  // doubled-quote escapes). Returns array of arrays of strings.
  function _splitCSV(text) {
    var rows = [];
    var row = [], field = '', inQuotes = false, quoteOpenAt = -1;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (inQuotes) {
        if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') { inQuotes = false; }
        else { field += c; }
      } else {
        if (c === '"' && field === '') { inQuotes = true; quoteOpenAt = i; }
        else if (c === ',') { row.push(field); field = ''; }
        else if (c === '\r') { /* swallow CR in CRLF */ }
        else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
        else { field += c; }
      }
    }
    // A quote still open at the end of the text swallowed every row after it into one cell: say where it opened.
    if (inQuotes) rows.unterminatedLine = text.slice(0, quoteOpenAt).split('\n').length;
    // Flush final field/row (no trailing newline).
    if (field.length || row.length) { row.push(field); rows.push(row); }
    // Drop trailing empty row that some editors append.
    if (rows.length &&
        rows[rows.length - 1].length === 1 &&
        rows[rows.length - 1][0] === '') {
      rows.pop();
    }
    return rows;
  }

  // bytes -> { text, note }. A BOM decides UTF-16/UTF-8; otherwise strict UTF-8, then Windows-1252 with a note.
  function _decode(buf) {
    var b = new Uint8Array(buf);
    if (b.length >= 2 && b[0] === 0xFF && b[1] === 0xFE) return { text: new TextDecoder('utf-16le').decode(b.subarray(2)), note: null };
    if (b.length >= 2 && b[0] === 0xFE && b[1] === 0xFF) return { text: new TextDecoder('utf-16be').decode(b.subarray(2)), note: null };
    try {
      var t = new TextDecoder('utf-8', { fatal: true }).decode(b);
      return { text: t.charCodeAt(0) === 0xFEFF ? t.slice(1) : t, note: null };
    } catch (e) {
      return { text: new TextDecoder('windows-1252').decode(b), note: 'This file is not UTF-8, so it was read as Windows-1252 (the encoding Excel uses for "CSV" files). Check that accented names look right; save as "CSV UTF-8" to be sure.' };
    }
  }

  function _coerce(value, type) {
    if (type === 'int') {
      if (value === '') {
        return { value: null, err: 'missing int' };
      }
      var n = Number(value);
      if (!Number.isFinite(n) || !Number.isInteger(n)) {
        return { value: null, err: 'not int: ' + value };
      }
      return { value: n };
    }
    if (type === 'float') {
      if (value === '') {
        return { value: null, err: 'missing float' };
      }
      var f = Number(value);
      if (!Number.isFinite(f)) {
        return { value: null, err: 'not float: ' + value };
      }
      return { value: f };
    }
    return { value: value };
  }

  /**
   * parse(text, columns, { requireHeaders }) -> { headers, rows, warnings }
   * requireHeaders (opt-in): a required float/int column that no header names refuses the file (no rows). Off by default because several pages
   * give their own, more specific reason from the rows (semicolon, tab, metafor names) and keep the page's input when rows are absent.
   *
   * text    — raw CSV string (RFC-4180)
   * columns — array of { name: string, type?: 'int'|'float'|'string' }
   *
   * Fuzzy header matching: any header within Levenshtein <= 2 of a declared
   * column name is silently remapped (with a warning in the warnings array).
   */
  function parse(text, columns, options) {
    columns = columns || [];
    var warnings = [];
    var matrix = _splitCSV(text);
    if (matrix.length === 0) {
      return { headers: [], rows: [], warnings: ['empty CSV'] };
    }
    if (matrix.unterminatedLine) {
      warnings.push('CSV rejected: the quoted cell that opens on line ' + matrix.unterminatedLine + ' is never closed, so every row after it would be read as part of that one cell. ' +
        'Close the quote (or remove it) and load the file again. Nothing was loaded.');
      return { headers: [], rows: [], warnings: warnings };
    }
    // A file that is not text at all (an image or a zip renamed .csv) decodes to control characters. Without this the
    // pages reported a header problem and the Windows-1252 note, and never said the file is not a CSV.
    if (/[\u0000-\u0008\u000E-\u001F]/.test(text.slice(0, 2000))) {
      warnings.push('CSV rejected: this file is not a text CSV (it contains binary data; an image, zip or Excel workbook renamed .csv?). Save the data as "CSV (comma delimited)" and load that file. Nothing was loaded.');
      return { headers: [], rows: [], warnings: warnings };
    }
    var rawHeaders = matrix[0].map(function (h) { return h.trim(); });
    // A header row that is ONE cell holding semicolons or tabs is a semicolon- or tab-separated file (Excel in many locales,
    // or a .tsv). It was reported as an unknown header on some pages and not at all on others.
    if (rawHeaders.length === 1 && /[;\t]/.test(rawHeaders[0])) {
      warnings.push('CSV rejected: the header row is separated by ' + (rawHeaders[0].indexOf(';') >= 0 ? 'semicolons' : 'tabs') +
        ', not commas. Save the data as "CSV (comma delimited)" (commas between fields, "." as the decimal point) and load it again. Nothing was loaded.');
      return { headers: rawHeaders, rows: [], warnings: warnings };
    }

    // Build headerMap: raw header string -> column descriptor (possibly fuzzy).
    // Two passes so a fuzzy near-match can NEVER hijack a column that another
    // header claims exactly (e.g. "sd" is Levenshtein 1 from "se" — without this
    // it would overwrite the real "se" with the standard deviation). Pass 1 takes
    // exact matches; pass 2 fuzzes only over columns not already claimed, and no
    // two headers may map to the same column.
    var headerMap = {}, claimed = {}, hi, ci;
    for (hi = 0; hi < rawHeaders.length; hi++) {
      var he = rawHeaders[hi];
      for (ci = 0; ci < columns.length; ci++) {
        if (he === columns[ci].name && !claimed[columns[ci].name]) { headerMap[he] = columns[ci]; claimed[columns[ci].name] = true; break; }
      }
    }
    // Pass 1a, over ALL headers before any synonym: the declared name after normalising case,
    // separators and a plural "s" ("YI", "se_i", "years"). An exact name must always win over a
    // synonym: in "Study,Effect,YI,SEI" the synonym "Effect" claimed yi first and the real "YI"
    // column was dropped (agy review of #785). Same-name-without-plural first, then plurals.
    for (var pass = 0; pass < 2; pass++) {
      for (hi = 0; hi < rawHeaders.length; hi++) {
        var hn = rawHeaders[hi];
        if (headerMap[hn] || hn === '') continue;
        for (ci = 0; ci < columns.length; ci++) {
          if (claimed[columns[ci].name]) continue;
          if (pass === 0 ? _norm(hn) === _norm(columns[ci].name) : _sameName(hn, columns[ci].name)) {
            headerMap[hn] = columns[ci]; claimed[columns[ci].name] = true;
            warnings.push('Header "' + hn + '" mapped to "' + columns[ci].name + '" (Levenshtein ' + _lev(hn, columns[ci].name, 99) + ')');
            break;
          }
        }
      }
    }
    // Pass 1b, over ALL headers before any edit-distance guess: empty headers and other names
    // of a declared quantity. Doing this per header inside the fuzzy pass made the result
    // depend on column order: in "study,yi,vi,se" the "vi" header met the still-unclaimed
    // "sei" (and was refused) before "se" could claim it (Codex review of #785).
    for (hi = 0; hi < rawHeaders.length; hi++) {
      var hs = rawHeaders[hi];
      if (headerMap[hs]) continue;                    // already claimed exactly
      // An empty header (a trailing comma) names no column. It was fuzzy-matched like any
      // other ("" is 2 edits from "vi"), so its empty cells landed in a number column.
      if (hs === '') {
        headerMap[hs] = { name: '' };
        warnings.push('Header "" (an empty column, e.g. a trailing comma) ignored');
        continue;
      }
      // Another name of the same quantity ("est" for "estimate", "se" for "SE"); it can never
      // lose to a different quantity ("est" is also 2 edits from "SE").
      var synCol = null;
      for (ci = 0; ci < columns.length && !synCol; ci++) {
        if (!claimed[columns[ci].name] && _sameQuantity(hs, columns[ci].name)) synCol = columns[ci];
      }
      if (synCol) {
        headerMap[hs] = synCol; claimed[synCol.name] = true;
        warnings.push('Header "' + hs + '" mapped to "' + synCol.name + '" (Levenshtein ' + _lev(hs, synCol.name, 99) + '), the same quantity');
      }
    }
    for (hi = 0; hi < rawHeaders.length; hi++) {
      var h = rawHeaders[hi];
      if (headerMap[h]) continue;                     // claimed exactly, by a synonym, or empty
      var bestCol = null, bestDist = Infinity;
      for (ci = 0; ci < columns.length; ci++) {
        if (claimed[columns[ci].name]) continue;      // don't hijack a claimed column
        var d = _lev(h, columns[ci].name, 3);
        if (d < bestDist) { bestDist = d; bestCol = columns[ci]; }
      }
      if (bestCol && bestDist <= 2) {
        // A number column is only matched by its own name (give or take case and anything
        // that is not a letter or digit: "SEI", "se_i") or another name of the same quantity ("se" for "sei").
        // A near miss that names a different known quantity is refused: "vi" (variances) is
        // 2 edits from "sei" (standard errors), "p" from "yi", "sd" from "se", and mapping them
        // analysed the wrong numbers behind a one-line warning. Other near misses ("es" for
        // "yi", "yr" for "year") keep the fuzzy map and its warning.
        if ((bestCol.type === 'float' || bestCol.type === 'int') && !_sameQuantity(h, bestCol.name) && _knownQuantity(h)) {
          if (_substitute(h, bestCol.name)) {
            warnings.push('CSV rejected: header "' + h + '" is not the "' + bestCol.name + '" column this page reads. ' +
              _scaleHint(h, bestCol.name) + 'Rename the header to "' + bestCol.name + '" only if the column holds ' +
              bestCol.name + '; nothing was loaded.');
            return { headers: rawHeaders, rows: [], warnings: warnings };
          }
          // A different known quantity that is no plausible stand-in ("p", "z", "df" next to an
          // unclaimed "vi" or "ni"): an extra column of its own, never mapped and never a refusal.
          headerMap[h] = { name: h };
          warnings.push('Header "' + h + '" not mapped to "' + bestCol.name + '": it names a different quantity; kept as an extra column');
          continue;
        }
        // A near miss must leave most of the name intact. "SE" and "yi" have two letters, so
        // every one- or two-letter header ("a", "id") and many short words ("age", "dose") are
        // within two edits of them; mapping those analysed an unrelated column as the standard
        // error behind a one-line warning. A number column is fuzzy-matched only when fewer than
        // half the characters of the shorter name differ ("efect" for "effect", "yeer" for
        // "year"), or when the header is an abbreviation of the column name ("yr" for "year",
        // "tot" for "total"); otherwise the header stays an extra column and the page reports
        // the required column as missing.
        if ((bestCol.type === 'float' || bestCol.type === 'int') && !_sameQuantity(h, bestCol.name) && !_sameName(h, bestCol.name) &&
            !_abbreviates(h, bestCol.name) &&
            2 * bestDist >= Math.min(_norm(h).length, _norm(bestCol.name).length)) {
          headerMap[h] = { name: h };
          warnings.push('Header "' + h + '" not mapped to "' + bestCol.name + '": the names are too different to be sure; kept as an extra column. Rename the header to "' + bestCol.name + '" if that column holds ' + bestCol.name + '.');
          continue;
        }
        headerMap[h] = bestCol; claimed[bestCol.name] = true;
        warnings.push('Header "' + h + '" mapped to "' + bestCol.name + '" (Levenshtein ' + bestDist + ')');
      } else {
        headerMap[h] = { name: h };                   // pass through as a plain column
      }
    }

    // Repeated raw headers reuse a descriptor; reject any repeated destination
    // before row assignment can silently overwrite an earlier cell.
    var destinations = new Set(), seenNorm = Object.create(null);
    for (hi = 0; hi < rawHeaders.length; hi++) {
      // "Std err" and " STD  ERR " are the same heading spelt twice: only the first is read and the second was dropped with no word. Said, not refused: the
      // pages that own their duplicate-column message (mh-peto) refuse it themselves.
      // "n" and "n (%)", "D+" and "D-" are different headings. The one named as unread is the one that fills no column of the page (an exact name wins over an
      // earlier variant of it, so it is not always the second).
      var nh = String(rawHeaders[hi]).toLowerCase().replace(/%/g, 'pct').replace(/\+/g, 'plus').replace(/[^a-z0-9]/g, '');
      var prior = nh ? seenNorm[nh] : undefined;
      if (prior !== undefined && prior !== rawHeaders[hi]) {
        var priorRead = columns.indexOf(headerMap[prior]) >= 0, thisRead = columns.indexOf(headerMap[rawHeaders[hi]]) >= 0;
        if (priorRead !== thisRead) warnings.push('Headings "' + prior + '" and "' + rawHeaders[hi] + '" are the same heading spelt differently. "' + (thisRead ? prior : rawHeaders[hi]) + '" is NOT read; check which one holds the numbers you mean.');
        if (thisRead) seenNorm[nh] = rawHeaders[hi];
      } else if (nh) seenNorm[nh] = rawHeaders[hi];
      var destination = headerMap[rawHeaders[hi]].name;
      if (destinations.has(destination)) {
        warnings.push('CSV rejected: duplicate or ambiguous header "' + rawHeaders[hi] +
          '" maps to "' + destination + '". Use unique column headers.');
        return { headers: rawHeaders, rows: [], warnings: warnings };
      }
      destinations.add(destination);
    }

    // A row with more non-empty cells than the header cannot be assigned to
    // columns: an unquoted comma in a label ("Smith et al., 2001,0.04,0.0361")
    // would shift every later cell left (yi=2001, vi=0.04). Refuse the whole
    // file, like a duplicate header, rather than silently dropping the excess.
    // A trailing empty cell (trailing comma) is not data and stays accepted.
    // Trailing empty headers (a trailing comma) are not columns: without this, the empty
    // column absorbed the extra cell of "Smith, 2001,0.2,0.1" and the shifted row passed.
    //
    // Cells under trailing empty headers: a column the file did not name (notes) is read as before
    // and ignored, but only when it cannot be a shifted row. It is a shifted row when that column
    // is filled in some rows and empty in others ("Jones 1999,0.1,0.2," then "Smith, 2001,0.2,0.1"),
    // or when it holds a number (every row shifted pushes the last number column into it).
    var width = rawHeaders.length;
    while (width > 0 && rawHeaders[width - 1] === '') width--;
    var full = rawHeaders.length;
    var _filled = function (c) { return String(c).trim() !== ''; };
    var _refuseRow = function (r0) {
      warnings.push('CSV rejected: row ' + r0 + ' has more cells than the header (' +
        matrix[r0].length + ' vs ' + width + '). Quote text that contains commas ' +
        '("Smith, 2001"), use commas between fields and "." as the decimal point.');
      return { headers: rawHeaders, rows: [], warnings: warnings };
    };
    var tailFilled = [], anyEmptyTail = false, rr;
    for (rr = 1; rr < matrix.length; rr++) {
      if (matrix[rr].slice(full).some(_filled)) return _refuseRow(rr);   // beyond every header
      if (matrix[rr].slice(width, full).some(_filled)) tailFilled.push(rr); else anyEmptyTail = true;
    }
    for (var tf = 0; tf < tailFilled.length; tf++) {
      var numericTail = matrix[tailFilled[tf]].slice(width, full).some(function (c) {
        return _filled(c) && Number.isFinite(Number(String(c).trim()));
      });
      if (anyEmptyTail || numericTail) return _refuseRow(tailFilled[tf]);
    }

    // A numeric column declared required must be named in the header (a missing label column is left to the page). Without this a file with no SE column
    // (only lower and upper limits, say) loaded as rows with the SE missing, with no message at all. Checked after the row-shape refusals above so
    // their more specific reasons (decimal comma, unquoted comma, extra cells) are given first.
    var missingReq = !(options && options.requireHeaders) ? [] : columns.filter(function (c) { return c.required && (c.type === 'float' || c.type === 'int') && !destinations.has(c.name); }).map(function (c) { return c.name; });
    if (missingReq.length) {
      warnings.push('CSV rejected: no column is headed ' + missingReq.join(', ') + ' (required). Found: ' + rawHeaders.map(function (h) { return '"' + h + '"'; }).join(', ') + '. Nothing was loaded.');
      return { headers: rawHeaders, rows: [], warnings: warnings };
    }

    var rows = [];
    for (var r = 1; r < matrix.length; r++) {
      var rowArr = matrix[r];
      var obj = {};
      for (var i = 0; i < rawHeaders.length; i++) {
        var col = headerMap[rawHeaders[i]];
        var raw = (rowArr[i] !== undefined ? rowArr[i] : '').trim();
        var result = _coerce(raw, col.type);
        if (result.err) {
          warnings.push('row ' + r + ': ' + result.err);
        }
        obj[col.name] = result.value;
      }
      rows.push(obj);
    }

    return { headers: rawHeaders, rows: rows, warnings: warnings, matched: Array.from(destinations) };
  }

  const _STYLE = `.alm-csv{display:grid;gap:.6rem;font:13px/1.4 system-ui,sans-serif}.alm-csv-row{display:flex;gap:.5rem;align-items:center;flex-wrap:wrap}.alm-csv input[type=file]{font:inherit;min-height:24px}.alm-csv textarea{min-height:6rem;width:100%;font:12px/1.35 ui-monospace,Consolas,monospace;padding:.4rem;border:1px solid var(--border,#cbd5e1);border-radius:6px;background:var(--input-bg,#fff);color:var(--ink,#15181d)}.alm-csv button{min-height:24px;padding:.3rem .6rem;border:1px solid var(--border,#cbd5e1);border-radius:6px;background:var(--panel,#fff);color:var(--ink,#15181d);cursor:pointer;font:inherit}.alm-csv details summary{cursor:pointer;font-weight:600}.alm-csv [data-section=warnings]{color:#b45309;font-size:12px}.alm-csv [data-section=warnings]:empty{display:none}.alm-csv table{border-collapse:collapse;font-size:12px;margin-top:.4rem}.alm-csv th,.alm-csv td{padding:.2rem .4rem;border:1px solid var(--border,#e2e8f0);text-align:left}@media (prefers-color-scheme:dark){.alm-csv textarea{background:var(--input-bg,#23272c);color:var(--ink,#e7e4dc);border-color:var(--border,#3a4048)}.alm-csv button{background:var(--panel,#23272c);color:var(--ink,#e7e4dc);border-color:var(--border,#3a4048)}.alm-csv [data-section=warnings]{color:#e0a85e}.alm-csv th,.alm-csv td{border-color:var(--border,#3a4048)}}`;
  let _stylesInjected = false;
  function _ensureStyle() {
    if (_stylesInjected) return;
    const s = document.createElement('style'); s.textContent = _STYLE;
    document.head.appendChild(s); _stylesInjected = true;
  }
  function _formatPanel(columns) {
    const rows = columns.map(c =>
      `<tr><td>${c.name}</td><td>${c.type || 'string'}</td><td>${c.required ? 'yes' : ''}</td><td>${c.example != null ? c.example : ''}</td></tr>`
    ).join('');
    return `<details data-section="format" open><summary>Expected CSV format</summary>
      <table><thead><tr><th>column</th><th>type</th><th>required</th><th>example</th></tr></thead><tbody>${rows}</tbody></table>
      <p style="margin-top:.4rem"><button type="button" data-action="sample">Download sample CSV</button></p>
    </details>`;
  }
  function _sampleCSV(columns) {
    const header = columns.map(c => c.name).join(',');
    const example = columns.map(c => {
      if (c.example != null) return c.example;
      if (c.type === 'int') return '1';
      if (c.type === 'float') return '0.1';
      return c.name === 'study' ? 'StudyA' : 'x';
    }).join(',');
    return header + '\n' + example;
  }
  function _download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  let _count = 0;
  function init(opts) {
    opts = opts || {};
    const target = typeof opts.target === 'string' ? document.querySelector(opts.target) : opts.target;
    if (!target) { console.warn('[alm.csvUpload] target not found'); return; }
    const columns = opts.columns || [];
    const onParse = typeof opts.onParse === 'function' ? opts.onParse : () => {};
    _ensureStyle();
    // Named by its visible words, not by an aria-label: the pages' stored comparisons cover every aria-label on the page.
    const n = _count = _count + 1;
    target.innerHTML = `
      <div class="alm-csv">
        <div class="alm-csv-row">
          <label id="alm-csv-l${n}">Upload CSV: <input type="file" accept=".csv,text/csv"></label>
          <span id="alm-csv-s${n}">or paste below:</span>
        </div>
        <textarea aria-labelledby="alm-csv-l${n} alm-csv-s${n}" placeholder="Paste CSV here (with header row)"></textarea>
        <div class="alm-csv-row">
          <button type="button" data-action="parse-paste">Parse pasted text</button>
        </div>
        <div data-section="warnings"></div>
        ${_formatPanel(columns)}
      </div>`;
    const fileInput = target.querySelector('input[type="file"]');
    const ta = target.querySelector('textarea');
    const warnEl = target.querySelector('[data-section="warnings"]');
    function _emit(text, note) {
      // Apps needing stricter schemas may supply their own parser; default unchanged.
      const result = (typeof opts.parse === 'function' ? opts.parse : parse)(text, columns, { requireHeaders: opts.requireHeaders === true });
      if (note && result && Array.isArray(result.warnings)) result.warnings.push(note);
      warnEl.textContent = result.warnings.map(w => String.fromCharCode(8226) + ' ' + w).join('\n');
      warnEl.style.whiteSpace = 'pre-wrap';
      // No study rows (empty file, heading row only, blank paste): most pages turn that into an empty table and clear the
      // studies already loaded. Say so and leave the page alone, unless the page words its own refusal (handlesNoRows).
      // A file with data under its heading that was refused still reaches the page: gosh and influence then clear the old
      // results and show their own refusal beside the analysis.
      const noData = String(text).split(/\r\n|\r|\n/).filter(line => /[^\s\uFEFF]/.test(line)).length <= 1;
      if (opts.handlesNoRows !== true && noData && result && Array.isArray(result.rows) && result.rows.length === 0) {
        const msg = 'Nothing was loaded and the studies already on the page were kept.';
        warnEl.textContent = (warnEl.textContent ? warnEl.textContent + '\n' : '') + String.fromCharCode(8226) + ' ' + msg;
        return;
      }
      // Rows came back but no heading names any column the page needs ('foo,bar' over numbers): the page would replace its studies with rows
      // it cannot read, often with no message. Name the headings and what was expected, and keep the old data.
      // handlesHeadings: the page refuses such a file itself, in its own error line, and keeps its data (mh-peto).
      if (opts.handlesNoRows !== true && opts.handlesHeadings !== true && result && Array.isArray(result.rows) && result.rows.length > 0 && Array.isArray(result.matched)) {
        const need = columns.filter(c => c.required && (c.type === 'float' || c.type === 'int'));
        if (need.length && !need.some(c => result.matched.indexOf(c.name) >= 0)) {
          const found = (result.headers || []).map(h => '"' + h + '"').join(', ');
          const msg = 'None of the headings (' + found + ') names a number column this page needs: ' + need.map(c => '"' + c.name + '"').join(', ') + '. Nothing was loaded and the studies already on the page were kept.';
          warnEl.textContent = (warnEl.textContent ? warnEl.textContent + '\n' : '') + String.fromCharCode(8226) + ' ' + msg;
          return;
        }
      }
      onParse(result);
    }
    fileInput.addEventListener('change', () => {
      const f = fileInput.files[0]; if (!f) return;
      const reader = new FileReader();
      // Read the bytes and decide the encoding here: readAsText assumes UTF-8, so a file saved by Excel as ANSI (Windows-1252) turned every
      // accented study name into U+FFFD with no message. UTF-8 is tried first (strictly); failing that the file is read as Windows-1252, and says so.
      if (typeof reader.readAsArrayBuffer === 'function' && typeof TextDecoder === 'function') {
        reader.onload = () => { const d = _decode(reader.result); _emit(d.text, d.note); };
        reader.readAsArrayBuffer(f);
      } else {
        reader.onload = () => _emit(String(reader.result));
        reader.readAsText(f);
      }
    });
    // A browser fires no change event when the same file is chosen again, so a file corrected and saved under the same name could not be
    // loaded a second time. Forget the last file when the chooser opens; until then its name stays visible beside the button.
    fileInput.addEventListener('click', () => { fileInput.value = ''; });
    target.querySelector('[data-action="parse-paste"]').addEventListener('click', () => {
      // An empty box used to reach most pages as an empty table, wiping the rows already loaded with no message.
      // A page that explains an empty paste itself opts in with handlesEmptyPaste: true.
      if (opts.handlesEmptyPaste !== true && opts.handlesNoRows !== true && !/\S/.test(ta.value)) {
        warnEl.textContent = String.fromCharCode(8226) + ' The paste box is empty, so nothing was parsed. The data already on the page was left as it was.';
        warnEl.style.whiteSpace = 'pre-wrap';
        return;
      }
      _emit(ta.value);
    });
    target.querySelector('[data-action="sample"]').addEventListener('click', () => {
      _download(new Blob([_sampleCSV(columns)], { type: 'text/csv' }), 'sample.csv');
    });
  }

  // Attach parse directly onto init so callers can use
  // window.alm.csvUpload.parse(text, columns).
  init.parse = parse;
  init.decode = _decode;

  window.alm = window.alm || {};
  window.alm.csvUpload = init;
})();
