/* shared/rve-extras.js — input parsing, conditioning (kappa), predictor centring,
 * R-script generation and export builders for rve-meta.
 *
 * The validated engine (shared/rve.js + shared/stats-qt.js) is NOT modified by
 * this file: everything here either prepares rows for AlmRVE.fitCORR or reads
 * its output. Centring changes only the design matrix handed to the engine.
 *
 *  - parseStudies(text): delimiter sniffing (comma / semicolon / tab), quote-aware
 *    splitting, optional header row (mapped by column name, incl. an SE column
 *    converted to vi = SE^2) and row/column-specific refusal messages.
 *  - kappaXtWX(rows, weights): 2-norm condition number of X'WX at the fitted
 *    CORR weights (ratio of extreme eigenvalues; X'WX is symmetric positive
 *    definite). KAPPA_THRESHOLD = 1e-9 / u, u = 2^-53, i.e. ~9.007e6: above it the
 *    first-order forward-error bound kappa*u exceeds 1e-9.
 *  - centreRows(rows): subtracts the arithmetic mean of every predictor column
 *    (not the intercept). Slopes, their SEs and df, and tau^2 are invariant;
 *    the intercept becomes the expected effect at the predictor means.
 *  - toRScript(state): a self-contained robumeta + clubSandwich script.
 *  - buildResult / toCoefficientCSV / toInputCSV / toReportMarkdown: exports.
 */
(function (global) {
  "use strict";

  var U = Math.pow(2, -53);
  var KAPPA_THRESHOLD = 1e-9 / U; // 9.007199254740992e6

  function UserError(msg) { var e = new Error(msg); e.userFacing = true; return e; }

  // ----- Parsing -------------------------------------------------------------

  function numericRow(line, delim) {
    var f;
    try { f = splitLine(line, delim, 1); } catch (e) { return false; }
    return f.length >= 3 && [f[1], f[2]].every(function (s) {
      s = s.trim();
      if (delim === ";") s = s.replace(",", "."); // a decimal comma, refused later with its own message
      return s !== "" && isFinite(Number(s));
    });
  }

  function sniffDelimiter(line) {
    // Count each candidate delimiter outside quoted fields, using splitLine's
    // rules for that delimiter (a quote opens a field only at the field start;
    // "" is an escaped quote). A tab inside a quoted CSV label therefore does
    // not make the line look like TSV, and a literal quote inside an unquoted
    // TSV label does not hide the tabs after it (B21, from draft PR #424).
    // A field starts after the counted delimiter and, for ";" and ",", after the other one too: a quoted field
    // that follows a comma ('...,"a;b;c;d"') hides its semicolons, so a comma-separated header naming a column
    // "a;b;c;d" is not read as semicolon-separated (Codex #779; R's read.csv reads it). The tab count keeps
    // field starts at tabs only, so a quote inside an unquoted TSV label still does not hide the tabs after it.
    function count(delim) {
      var starts = delim === "\t" ? "\t" : ",;";
      var n = 0, inQ = false, quoted = false, atStart = true;
      for (var i = 0; i < line.length; i++) {
        var ch = line.charAt(i);
        if (inQ) {
          if (ch === '"') {
            if (line.charAt(i + 1) === '"') { i++; continue; }
            inQ = false;
          }
          continue;
        }
        if (ch === '"' && !quoted && atStart) { inQ = true; quoted = true; continue; }
        if (starts.indexOf(ch) >= 0) { if (ch === delim) n++; quoted = false; atStart = true; continue; }
        if (ch.trim() !== "") atStart = false;
      }
      return n;
    }
    var tab = count("\t"), semi = count(";"), comma = count(",");
    if (tab > 0) return "\t";
    if (semi > 0 && semi >= comma) {
      // Commas and semicolons both occur: when only the comma reading gives a numeric yi and vi, the semicolons
      // belong to a label ('Study "a;b;c",.1,.04', whose quotes are literal because they open mid-field).
      if (comma > 1 && numericRow(line, ",") && !numericRow(line, ";")) return ",";
      return ";";
    }
    return ",";
  }

  // Quote-aware split. Fields may be wrapped in double quotes; "" inside quotes is
  // a literal quote. Surrounding whitespace is trimmed outside quotes, unless
  // keepSpace is set: then a field keeps it, as R's read.csv (strip.white =
  // FALSE) does, including whitespace before an opening or after a closing quote.
  // With info, info.literalQuote[k] is true when field k holds a double quote that did not open the field: it
  // is kept as text here (and on main), but R's read.csv removes it (Codex #779 r13).
  function splitLine(line, delim, lineNo, keepSpace, info) {
    var out = [], cur = "", inQ = false, quoted = false, i = 0, lit = [];
    if (info) info.literalQuote = lit;
    while (i < line.length) {
      var ch = line.charAt(i);
      if (inQ) {
        if (ch === '"') {
          if (line.charAt(i + 1) === '"') { cur += '"'; i += 2; continue; }
          inQ = false; i++; continue;
        }
        cur += ch; i++; continue;
      }
      if (ch === '"' && !quoted && cur.trim() === "") { inQ = true; quoted = true; if (!keepSpace) cur = ""; i++; continue; }
      if (ch === delim) { lit.push(!quoted && cur.indexOf('"') >= 0); out.push(quoted || keepSpace ? cur : cur.trim()); cur = ""; quoted = false; i++; continue; }
      if (quoted) {
        if (ch.trim() !== "") throw UserError("Line " + lineNo + ": text after a closing quote; check the quoting of this row.");
        if (keepSpace) cur += ch;
        i++; continue; // Whitespace outside the closing quote is field content only with keepSpace.
      }
      cur += ch; i++;
    }
    if (inQ) throw UserError("Line " + lineNo + ": unclosed double quote.");
    lit.push(!quoted && cur.indexOf('"') >= 0);
    out.push(quoted || keepSpace ? cur : cur.trim());
    return out;
  }

  var NAMES = {
    cluster: ["cluster", "study", "studyid", "study_id", "studynum", "trial", "author", "id"],  // "id" last: in metafor-style data it is usually the effect id
    yi: ["yi", "es", "effect", "effectsize", "effect_size", "estimate", "smd", "lnor", "logor", "y", "g", "d"],  // one-letter names last: with a specific name present, "y", "g" or "d" is usually a moderator
    vi: ["vi", "v", "var", "variance", "var.eff.size", "var_eff_size", "sampling_variance"],
    se: ["se", "sei", "sete", "std.err", "std_err", "stderr", "standard_error"]
  };
  function canon(s) { return String(s).trim().toLowerCase().replace(/\s+/g, "_"); }
  function isNumberText(s) { return /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(String(s).trim()); }

  // R's read.csv (type.convert, na.strings = "NA") reads a column as numeric
  // when every entry is a decimal or hexadecimal number, Inf/infinity, NaN or NA.
  var R_NUMBER = /^\s*[+-]?(?:(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|0x(?:[0-9a-f]+\.?[0-9a-f]*|\.[0-9a-f]+)(?:p[+-]?\d+)?|inf(?:inity)?|nan)\s*$/i;
  function rNumberValue(s) {
    var t = String(s).trim(), sign = /^-/.test(t) ? -1 : 1;
    t = t.replace(/^[+-]/, "");
    var hex = t.match(/^0x([0-9a-f]*)\.?([0-9a-f]*)(?:p([+-]?\d+))?$/i);
    if (!hex) return sign * Number(/^inf/i.test(t) ? Infinity : /^nan$/i.test(t) ? NaN : t);
    var v = 0, digits = hex[1] + hex[2];
    for (var i = 0; i < digits.length; i++) v = v * 16 + parseInt(digits.charAt(i), 16);
    return sign * v * Math.pow(2, Number(hex[3] || 0) - 4 * hex[2].length);
  }
  // robumeta orders clusters by as.factor(studynum), which sorts a numeric
  // column numerically ("2" < "10", and "007" and "7" are one study). Type the
  // cluster column as read.csv would; a numeric column must be finite.
  // type.convert() tries logical before numeric: a column of exactly T, F,
  // TRUE or FALSE (case-sensitive, after quote removal) is logical, and
  // as.factor(<logical>) has the levels "FALSE" < "TRUE". Those labels are
  // what the C-locale string path sorts, so the column becomes them.
  var R_LOGICAL = /^(?:T|F|TRUE|FALSE)$/;
  function typeClusters(rows, lineNos) {
    var labels = rows.map(function (r) { return r.cluster; });
    if (labels.every(function (s) { return R_LOGICAL.test(s) || s === "NA"; }) && labels.some(function (s) { return s !== "NA"; })) {
      labels.forEach(function (s, i) {
        if (s === "NA") throw UserError("Line " + lineNos[i] + ": cluster label 'NA' is missing. Every other cluster label is T/F/TRUE/FALSE, so R's read.csv would read this column as logical. Give every row a cluster label.");
        rows[i].cluster = s.charAt(0) === "T" ? "TRUE" : "FALSE";
      });
      return false;
    }
    if (!labels.every(function (s) { return R_NUMBER.test(s) || String(s).trim() === "NA"; })) return false;
    labels.forEach(function (s, i) {
      var v = String(s).trim() === "NA" ? NaN : rNumberValue(s);
      if (!isFinite(v)) throw UserError("Line " + lineNos[i] + ": cluster label '" + s + "' is not a finite number. Every other cluster label is a number, so R's read.csv would read this column as numeric. Use finite numbers, or text labels, for every cluster.");
      rows[i].cluster = v;
    });
    return true;
  }

  // Text cluster labels that differ only by surrounding whitespace or letter
  // case ("A " and "A"; "B" and "b") are different labels to read.csv, so they
  // stay separate clusters, as in robumeta. Name each such group of labels, in
  // order of first appearance, so a typo cannot split a study silently.
  function similarLabelNotes(rows) {
    var groups = new Map(), order = [];   // a Map: "__proto__" is an ordinary label (Codex #779)
    rows.forEach(function (r) {
      var label = String(r.cluster), key = label.trim().toLowerCase();
      if (!groups.has(key)) { groups.set(key, []); order.push(key); }
      if (groups.get(key).indexOf(label) < 0) groups.get(key).push(label);
    });
    var notes = [];
    order.forEach(function (key) {
      var labels = groups.get(key);
      if (labels.length < 2) return;
      var trimmed = labels.map(function (l) { return l.trim(); });
      var space = trimmed.some(function (t, i) { return t !== labels[i]; });
      var kase = trimmed.some(function (t) { return t !== trimmed[0]; });
      var how = space && kase ? "surrounding whitespace and letter case" : (space ? "surrounding whitespace" : "letter case");
      notes.push("Cluster labels " + labels.map(function (l) { return JSON.stringify(l); }).join(", ") + " differ only by " + how +
        ". R's read.csv reads them as different labels, so they are kept as separate clusters, as robumeta and clubSandwich would. If they are the same study, make the labels identical.");
    });
    return notes;
  }

  // A label with double quotes inside its text ('Smith; Jones; "pilot"') is kept as written, as main reads it,
  // but R's read.csv drops the quotes. Name each such line, R's label, and any line whose label R's reading
  // matches: there R merges two clusters that are separate here, and the fit differs (Codex #779 r13).
  function literalQuoteNotes(rows, lineNos, idx) {
    return idx.map(function (i) {
      var label = String(rows[i].cluster), rLabel = label.replace(/"/g, ""), same = [];
      rows.forEach(function (r, j) {
        var l = String(r.cluster);
        if (j !== i && l !== label && l.replace(/"/g, "") === rLabel && same.indexOf(lineNos[j]) < 0) same.push(lineNos[j]);
      });
      return "Line " + lineNos[i] + ": cluster label '" + label + "' has double quotes inside the label. They are kept as part of the label; R's read.csv removes them and reads '" + rLabel + "'" +
        (same.length ? ", the label on line" + (same.length > 1 ? "s " : " ") + same.join(", ") + ": R puts lines " + [lineNos[i]].concat(same).join(" and ") +
          " in one cluster, so robumeta's result differs from this one. If they are the same study, make the labels identical." :
          ". Wrap the whole label in double quotes (escape an inner quote as \"\") to make the reading the same in both.");
    });
  }

  // Returns { rows, predictorNames (from header or null), header, delimiter,
  //           seColumn, roleNotes, clusterLabelNotes, nPredictors }
  function parseStudies(text) {
    // A byte-order mark at the start of the document is an encoding marker, not part of the first cluster label
    // ("\uFEFFA" and "A" were two clusters: 5 instead of 4, pooled 0.44 instead of 0.45; Codex #779). R's
    // read.csv(fileEncoding = "UTF-8-BOM") drops it the same way. Label whitespace is untouched.
    var lines = String(text == null ? "" : text).replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
    var data = [];
    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i];
      // A line starting with "#" is data (a cluster label may start with "#"),
      // exactly as R's read.csv (comment.char = "") reads it. Every non-blank
      // line reaches validation: it is read, or the input is refused (B21).
      if (!raw.trim()) continue;
      data.push({ no: i + 1, text: raw });
    }
    if (!data.length) throw UserError("No data rows. Paste one row per effect: cluster, yi, vi, then any predictors.");
    // Leading lines with fewer than 3 fields (for example "# comment") refuse
    // the input. Name each one, and also report the first error in the table
    // that follows, so a note line cannot hide a malformed observation below
    // it. No rows are returned when any error is found (from draft PR #419).
    var errors = [], start = 0;
    for (; start < data.length; start++) {
      var leading = data[start], leadingDelim = sniffDelimiter(leading.text), fields;
      try { fields = splitLine(leading.text, leadingDelim, leading.no); }
      catch (e) {
        if (!e.userFacing) throw e;
        break; // parseStudyTable reports this quoting error below.
      }
      if (fields.length >= 3) break;
      var leadingName = leadingDelim === "\t" ? "tab" : (leadingDelim === ";" ? "semicolon" : "comma");
      errors.push("Line " + leading.no + ": needs at least 3 " + leadingName + "-separated columns (cluster, yi, vi); found " + fields.length + ".");
    }
    if (!errors.length) return parseStudyTable(data);
    if (start < data.length) {
      try { parseStudyTable(data.slice(start)); }
      catch (e) {
        if (!e.userFacing) throw e;
        errors.push(e.message);
      }
    }
    throw UserError(errors.join("\n"));
  }

  function parseStudyTable(data) {
    var delim = sniffDelimiter(data[0].text);
    var delimName = delim === "\t" ? "tab" : (delim === ";" ? "semicolon" : "comma");
    // Cluster labels keep their surrounding whitespace (raw), as read.csv keeps
    // it: "A " and "A" are two clusters in robumeta (owner decision, B2).
    var parsed = data.map(function (d) {
      var info = {};
      return { no: d.no, f: splitLine(d.text, delim, d.no, false, info), raw: splitLine(d.text, delim, d.no, true), literalQuote: info.literalQuote };
    });

    var header = null, colCluster = 0, colY = 1, colV = 2, colSE = -1, predCols = null;
    var roleNotes = [];
    var first = parsed[0].f;
    // Remove a header only when all required roles have recognized names.
    // Otherwise validate the first row as data, including any malformed values.
    var c = first.map(canon);
    // Several columns can match one role ("id" and "study"; "g" and "yi"). Take
    // the best name in the role's list (most specific first), not the leftmost
    // column: otherwise an effect-size id becomes the cluster, or a moderator
    // named "g" becomes the effect size, and the intended column a slope.
    function find(list) { for (var n = 0; n < list.length; n++) { var a = c.indexOf(list[n]); if (a >= 0) return a; } return -1; }
    var fc = find(NAMES.cluster), fy = find(NAMES.yi), fv = find(NAMES.vi), fs = find(NAMES.se);
    if (fc >= 0 && fy >= 0 && (fv >= 0 || fs >= 0)) {
      header = first.map(function (h) { return String(h).trim(); });
      parsed.shift();
      colCluster = fc; colY = fy; colV = fv; colSE = fv >= 0 ? -1 : fs;
      predCols = [];
      for (var hc = 0; hc < header.length; hc++) if (hc !== colCluster && hc !== colY && hc !== colV && hc !== colSE) predCols.push(hc);
      if (!parsed.length) throw UserError("Only a header row was found; add data rows below it.");
      // A column that also matches a role but was not chosen is fitted as a
      // predictor; robumeta would fit only the formula's terms, so say so.
      var roleOf = function (list, chosen, role) {
        var others = [];
        for (var a = 0; a < c.length; a++) if (a !== chosen && list.indexOf(c[a]) >= 0) others.push("'" + header[a] + "' (column " + (a + 1) + ")");
        if (others.length) roleNotes.push("Header: '" + header[chosen] + "' (column " + (chosen + 1) + ") is the " + role + "; " + others.join(", ") +
          (others.length > 1 ? " also match" : " also matches") + " that role and " + (others.length > 1 ? "are" : "is") + " fitted as a predictor. Remove or rename the column if it is not a moderator.");
      };
      roleOf(NAMES.cluster, colCluster, "cluster");
      roleOf(NAMES.yi, colY, "effect size");
      if (colSE < 0) roleOf(NAMES.vi.concat(NAMES.se), colV, "sampling variance");
      else roleOf(NAMES.se, colSE, "standard error");
    }
    if (!header) {
      if (first.length < 3) {
        throw UserError("Line " + parsed[0].no + ": needs at least 3 " + delimName + "-separated columns (cluster, yi, vi); found " + first.length + ".");
      }
    }
    var width = header ? header.length : first.length;
    if (!predCols) { predCols = []; for (var pc = 3; pc < width; pc++) predCols.push(pc); }
    var colLabel = function (col) {
      return header ? "'" + header[col] + "' (column " + (col + 1) + ")" : "column " + (col + 1);
    };

    var rows = [], lineNos = [], quotedLabelRows = [];
    parsed.forEach(function (r) {
      lineNos.push(r.no);
      var f = r.f;
      if (f.length < 3) throw UserError("Line " + r.no + ": needs at least cluster, yi, vi (" + delimName + "-separated); found " + f.length + " column" + (f.length === 1 ? "" : "s") + ".");
      if (f.length !== width) {
        var hint = (delim === "," && f.length > width) ? " If a cluster label contains a comma, wrap it in double quotes." : "";
        throw UserError("Line " + r.no + ": inconsistent number of columns (" + f.length + ", expected " + width + ")." + hint);
      }
      var cluster = r.raw[colCluster];
      if (!cluster || !String(cluster).trim()) throw UserError("Line " + r.no + ": empty cluster label.");
      if (/[\u0000]/.test(cluster)) throw UserError("Line " + r.no + ": cluster label contains a NUL character.");
      var ys = f[colY];
      if (!isNumberText(ys)) {
        var dc = (delim === ";" && /^[+-]?\d+,\d+$/.test(String(ys).trim())) ? " Decimal commas are not supported; use a point (0.45, not 0,45)." : "";
        throw UserError("Line " + r.no + ": effect size yi " + (header ? colLabel(colY) + " " : "") + "'" + ys + "' is not a number." + dc);
      }
      var yi = Number(ys), vi;
      if (colSE >= 0) {
        var ss = f[colSE];
        if (!isNumberText(ss) || !(Number(ss) > 0)) throw UserError("Line " + r.no + ": standard error " + colLabel(colSE) + " must be a positive number (got '" + ss + "').");
        vi = Number(ss) * Number(ss);
      } else {
        var vs = f[colV];
        if (!isNumberText(vs)) throw UserError("Line " + r.no + ": sampling variance vi '" + vs + "' is not a number.");
        vi = Number(vs);
        if (!(vi > 0)) throw UserError("Line " + r.no + ": vi must be a positive sampling variance (got " + vs + "). If this column holds standard errors, add a header row naming it 'se' (vi = SE\u00b2 is then computed).");
      }
      if (!isFinite(yi) || !isFinite(vi)) throw UserError("Line " + r.no + ": yi/vi out of range.");
      var xs = [1];
      for (var q = 0; q < predCols.length; q++) {
        var col = predCols[q], s = f[col];
        if (!isNumberText(s) || !isFinite(Number(s))) {
          throw UserError("Line " + r.no + ": predictor " + colLabel(col) + " value '" + s + "' is not a number. Missing values are not imputed: remove the row or fill in the value. Text categories must be coded as numbers (e.g. 0/1).");
        }
        xs.push(Number(s));
      }
      if (r.literalQuote[colCluster]) quotedLabelRows.push(rows.length);
      rows.push({ cluster: String(cluster), yi: yi, vi: vi, X: xs });
    });
    var clusterNumeric = typeClusters(rows, lineNos);
    return {
      clusterLabelNotes: clusterNumeric ? [] : similarLabelNotes(rows).concat(literalQuoteNotes(rows, lineNos, quotedLabelRows)),
      rows: rows,
      clusterNumeric: clusterNumeric,
      predictorNames: header ? predCols.map(function (cc) { return header[cc]; }) : null,
      header: !!header,
      delimiter: delimName,
      seColumn: colSE >= 0,
      roleNotes: roleNotes,
      // Without a header nothing says whether column 3 holds variances or standard errors: say how it was read.
      columnNote: header ? null : "No header row: column 3 was read as the sampling variance (SE squared). If it holds standard errors, add the header row cluster, yi, se.",
      nPredictors: predCols.length
    };
  }

  // ----- Conditioning ----------------------------------------------------------

  function xtwx(rows, weights) {
    var p = rows[0].X.length, M = [];
    for (var a = 0; a < p; a++) { M.push(new Array(p).fill(0)); }
    for (var i = 0; i < rows.length; i++) {
      var x = rows[i].X, w = weights[i];
      for (var r = 0; r < p; r++) for (var c = 0; c < p; c++) M[r][c] += w * x[r] * x[c];
    }
    return M;
  }

  // Eigenvalues of a symmetric matrix by cyclic Jacobi with a RELATIVE stopping rule: rotate until every off-diagonal
  // entry is negligible against its own two diagonal entries. (An absolute rule leaves a small block unrotated when
  // another entry is much larger, and reports half or less of its condition number.)
  function jacobiValues(A) {
    var n = A.length;
    A = A.map(function (r) { return r.slice(); });
    for (var sweep = 0, moved = true; moved && sweep < 100; sweep++) {
      moved = false;
      for (var p = 0; p < n; p++) for (var q = p + 1; q < n; q++) {
        var apq = A[p][q];
        if (apq === 0 || Math.abs(apq) <= 1e-17 * Math.sqrt(Math.abs(A[p][p])) * Math.sqrt(Math.abs(A[q][q]))) continue;
        moved = true;
        var theta = (A[q][q] - A[p][p]) / (2 * apq);
        var t = isFinite(theta * theta) ? (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1)) : 1 / (2 * theta);
        var c = 1 / Math.sqrt(t * t + 1), s = t * c;
        A[p][p] -= t * apq; A[q][q] += t * apq; A[p][q] = A[q][p] = 0;
        for (var r = 0; r < n; r++) if (r !== p && r !== q) {
          var arp = A[r][p], arq = A[r][q];
          A[r][p] = A[p][r] = c * arp - s * arq;
          A[r][q] = A[q][r] = s * arp + c * arq;
        }
      }
    }
    return A.map(function (r, i) { return r[i]; });
  }

  function kappaXtWX(rows, weights) {
    if (!rows.length) return NaN;
    var M = xtwx(rows, weights);
    if (M.length === 1) return 1;
    // Normalize so a common fitted-weight scale cannot underflow or overflow; it cancels in the ratio.
    var scale = 0;
    for (var r = 0; r < M.length; r++) for (var c = 0; c < M.length; c++) scale = Math.max(scale, Math.abs(M[r][c]));
    if (scale > 0 && isFinite(scale)) {
      for (var a = 0; a < M.length; a++) for (var b = 0; b < M.length; b++) M[a][b] /= scale;
    }
    var eig = jacobiValues(M).map(Math.abs);
    var mx = Math.max.apply(null, eig), mn = Math.min.apply(null, eig);
    return mn > 0 ? mx / mn : Infinity;
  }

  // ----- Centring --------------------------------------------------------------

  function centreRows(rows) {
    var p = rows[0].X.length, n = rows.length, means = [];
    for (var j = 1; j < p; j++) {
      var s = 0;
      for (var i = 0; i < n; i++) s += rows[i].X[j];
      means.push(s / n);
    }
    var out = rows.map(function (r) {
      var X = [1];
      for (var j2 = 1; j2 < p; j2++) X.push(r.X[j2] - means[j2 - 1]);
      return { cluster: r.cluster, yi: r.yi, vi: r.vi, X: X };
    });
    return { rows: out, means: means };
  }

  // ----- Working-correlation sensitivity ---------------------------------------
  // Refits the unchanged engine at each rho of robumeta::sensitivity()'s grid
  // (0, 0.2, ..., 1) and adds the inferential columns sensitivity() omits (df, CI,
  // p). Flags coefficients whose sign, or whose p < 0.05 status, changes across rho.
  var RHO_GRID = [0, 0.2, 0.4, 0.6, 0.8, 1];
  function rhoSensitivity(rows, grid) {
    grid = grid || RHO_GRID;
    var fits = grid.map(function (rho) {
      try {
        var f = global.AlmRVE.fitCORR(rows, { rho: rho });
        return { rho: rho, tau2: f.tau2, summary: global.AlmRVE.summary(f) };
      } catch (e) { return { rho: rho, error: e.message }; }
    });
    var ok = fits.filter(function (f) { return !f.error; });
    var p = ok.length ? ok[0].summary.length : 0, flags = [];
    for (var j = 0; j < p; j++) {
      var est = ok.map(function (f) { return f.summary[j].estimate; });
      var sig = ok.map(function (f) { return f.summary[j].p < 0.05; });
      flags.push({
        coef_index: j,
        sign_changes: est.some(function (e) { return e > 0; }) && est.some(function (e) { return e < 0; }),
        significance_changes: sig.some(Boolean) && sig.some(function (x) { return !x; })
      });
    }
    return { grid: grid.slice(), fits: fits, flags: flags };
  }

  function toRhoSensitivityCSV(sens, coefNames) {
    var L = [["rho", "term", "estimate", "se", "t", "df", "ci_lo", "ci_hi", "p", "tau2"].join(",")];
    sens.fits.forEach(function (f) {
      if (f.error) { L.push([f.rho, csvCell("(refused: " + f.error + ")"), "", "", "", "", "", "", "", ""].join(",")); return; }
      f.summary.forEach(function (s, j) {
        L.push([f.rho, csvCell(coefNames[j]), s.estimate, s.se, s.t, s.df, s.ci_lo, s.ci_hi, s.p, f.tau2].map(String).join(","));
      });
    });
    return L.join("\r\n") + "\r\n";
  }


  // ----- Tipping points in the working correlation ---------------------------------
  // Scans rho on a fine grid (default 0, 0.01, ..., 1), and wherever a coefficient's p < alpha status or
  // its sign changes between two neighbouring accepted fits, finds the rho at which it changes by
  // bisection (to tol, default 1e-10) on the same engine. Refused fits (e.g. singular at some rho) are
  // skipped and listed; a bracket that straddles a refused value is not bisected and is reported as such.
  function rhoTipping(rows, opts) {
    opts = opts || {};
    var steps = opts.steps || 100, alpha = opts.alpha === undefined ? 0.05 : opts.alpha, tol = opts.tol || 1e-10;
    var t0 = typeof performance !== "undefined" ? performance.now() : Date.now(), evals = 0;
    function fit(rho) {
      evals++;
      try { var f = global.AlmRVE.fitCORR(rows, { rho: rho }); return { rho: rho, tau2: f.tau2, summary: global.AlmRVE.summary(f) }; }
      catch (e) { return { rho: rho, error: e.message }; }
    }
    var pts = [], i;
    for (i = 0; i <= steps; i++) pts.push(fit(i / steps));
    var refused = pts.filter(function (f) { return f.error; }).map(function (f) { return f.rho; });
    var ok = pts.filter(function (f) { return !f.error; });
    var P = ok.length ? ok[0].summary.length : 0, series = [], tipping = [], unresolved = [];
    for (var j = 0; j < P; j++) {
      series.push(pts.map(function (f) { return f.error ? { rho: f.rho, error: true } : { rho: f.rho, estimate: f.summary[j].estimate, p: f.summary[j].p, ci_lo: f.summary[j].ci_lo, ci_hi: f.summary[j].ci_hi }; }));
      [["p", function (f) { return f.summary[j].p - alpha; }], ["sign", function (f) { return f.summary[j].estimate; }]].forEach(function (kind) {
        var g = kind[1];
        for (var a = 0; a + 1 < pts.length; a++) {
          var A = pts[a], B = pts[a + 1];
          if (A.error || B.error) {
            continue;
          }
          var ga = g(A), gb = g(B);
          if (ga === 0 || gb === 0 || (ga < 0) === (gb < 0)) {
            if (ga === 0 && kind[0] === "p") tipping.push({ coef_index: j, kind: "p", rho: A.rho, from: "equal", exact: true });
            continue;
          }
          var lo = A.rho, hi = B.rho, glo = ga, mid, fm, bad = false;
          for (var it = 0; it < 200 && hi - lo > tol; it++) {
            mid = (lo + hi) / 2; fm = fit(mid);
            if (fm.error) { bad = true; break; }
            var gm = g(fm);
            if ((gm < 0) === (glo < 0)) { lo = mid; glo = gm; } else hi = mid;
          }
          if (bad) { unresolved.push({ coef_index: j, kind: kind[0], between: [A.rho, B.rho] }); continue; }
          var r = (lo + hi) / 2, fr = fit(r);
          tipping.push({ coef_index: j, kind: kind[0], rho: r, significant_below: kind[0] === "p" ? ga < 0 : undefined, from_to: [A.rho, B.rho],
            p_at_tipping: fr.error ? null : fr.summary[j].p, estimate_at_tipping: fr.error ? null : fr.summary[j].estimate });
        }
      });
    }
    // Crossings that sit between two accepted grid points but beyond a refused value are not seen: say so.
    var t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
    return { steps: steps, alpha: alpha, series: series, tipping: tipping, refused: refused, unresolved: unresolved, evaluations: evals, ms: t1 - t0 };
  }

  // robumeta + clubSandwich script that locates the same tipping points with uniroot, for running in R.
  // It is generated from the same data block as toRScript. Ahmadmeta cannot run it where R is not installed;
  // the file says so, and the page does not claim the comparison was made.
  function toRhoTippingRScript(state, alpha) {
    alpha = alpha === undefined ? 0.05 : alpha;
    var lines = toRScript(Object.assign({}, state, { model: "CORR" })).split("\n"), idx = -1, i;
    for (i = 0; i < lines.length; i++) if (/^fit <- robu\(/.test(lines[i])) { idx = i; break; }
    if (idx < 0) throw new Error("rho tipping script: could not find the fit line");
    var m = /^fit <- robu\((.*?), data = d,/.exec(lines[idx]), formula = m[1];
    var L = lines.slice(0, idx);
    L.push("# ---- Tipping points in the working correlation rho (Ahmadmeta rve-meta) ----");
    L.push("# NOT RUN by Ahmadmeta: it has no R here. Run this in R and compare with the tipping points shown on the page.");
    L.push("at_rho <- function(rho) {");
    L.push("  f <- robu(" + formula + ", data = d, studynum = cluster, var.eff.size = vi,");
    L.push("            modelweights = \"CORR\", rho = rho, small = TRUE)");
    L.push("  ct <- as.data.frame(coef_test(f, vcov = \"CR2\", test = \"Satterthwaite\"))");
    L.push("  list(est = ct$beta, p = ct$p_Satt)");
    L.push("}");
    L.push("alpha <- " + rNum(alpha));
    L.push("grid <- seq(0, 1, by = 0.01)");
    L.push("res <- lapply(grid, function(r) tryCatch(at_rho(r), error = function(e) NULL))");
    L.push("ok <- !vapply(res, is.null, logical(1))");
    L.push("cat(\"rho values refused by robu:\", if (all(ok)) \"none\" else paste(grid[!ok], collapse = \", \"), \"\\n\")");
    L.push("P <- length(res[[which(ok)[1]]]$est)");
    L.push("for (j in seq_len(P)) {");
    L.push("  for (kind in c(\"p\", \"sign\")) {");
    L.push("    g <- function(r) { v <- at_rho(r); if (kind == \"p\") v$p[j] - alpha else v$est[j] }");
    L.push("    gv <- vapply(which(ok), function(i) if (kind == \"p\") res[[i]]$p[j] - alpha else res[[i]]$est[j], numeric(1))");
    L.push("    idx <- which(ok)");
    L.push("    for (a in seq_len(length(idx) - 1)) {");
    L.push("      if (idx[a + 1] != idx[a] + 1) next");
    L.push("      if (gv[a] * gv[a + 1] < 0) {");
    L.push("        r <- uniroot(g, c(grid[idx[a]], grid[idx[a + 1]]), tol = 1e-12)$root");
    L.push("        cat(sprintf(\"coefficient %d: %s tipping point at rho = %.8f\\n\", j, kind, r))");
    L.push("      }");
    L.push("    }");
    L.push("  }");
    L.push("}");
    L.push("sessionInfo()");
    return L.join("\n") + "\n";
  }

  // ----- R script ----------------------------------------------------------------

  function rString(s) {
    var out = '"';
    var str = String(s);
    for (var i = 0; i < str.length; i++) {
      var cp = str.codePointAt(i);
      if (cp > 0xffff) i++;
      if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd; // lone surrogate
      if (cp === 0x5c) out += "\\\\";
      else if (cp === 0x22) out += '\\"';
      else if (cp === 0x0a) out += "\\n";
      else if (cp === 0x0d) out += "\\r";
      else if (cp === 0x09) out += "\\t";
      else if (cp === 0) out += "\\uFFFD";
      else if (cp < 0x20 || cp === 0x7f) out += "\\x" + ("0" + cp.toString(16)).slice(-2);
      else if (cp > 0x7e) out += cp > 0xffff ? "\\U{" + cp.toString(16) + "}" : "\\u{" + cp.toString(16) + "}";
      else out += String.fromCharCode(cp);
    }
    return out + '"';
  }

  var R_RESERVED = ["if", "else", "repeat", "while", "function", "for", "next", "break", "TRUE", "FALSE", "NULL", "Inf", "NaN", "NA", "NA_integer_", "NA_real_", "NA_character_", "NA_complex_", "in", "T", "F"];
  function rColumnNames(names) {
    // Also reserve the column names robu() adds to its internal data frame
    // (study, k, weights, pred, e, ...): a predictor called "study" otherwise
    // makes robu fail with "arguments must have same length".
    var used = { cluster: 1, yi: 1, vi: 1, d: 1, fit: 1, ct: 1, study: 1, studynum: 1, k: 1, weights: 1,
                 pred: 1, e: 1, userweights: 1, ImH: 1, predictor_labels: 1 };
    return names.map(function (nm, i) {
      var b = String(nm == null ? "" : nm).normalize ? String(nm).normalize("NFKD") : String(nm);
      b = b.replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
      if (!b) b = "x" + (i + 1);
      if (!/^[A-Za-z]/.test(b)) b = "x_" + b;
      if (R_RESERVED.indexOf(b) >= 0) b = b + "_";
      b = b.slice(0, 40);
      var base = b, k = 2;
      while (used[b] || used[b + "_c"]) b = base + "_" + (k++);
      used[b] = 1; used[b + "_c"] = 1;
      return b;
    });
  }

  function rNum(x) {
    if (!isFinite(x)) throw new Error("non-finite value cannot be written to R");
    return String(x);
  }

  // state: { rows (raw, uncentred, X incl. intercept), names, rho, centred, version }
  function toRScript(state) {
    var rows = state.rows, p = rows[0].X.length, q = p - 1;
    var names = (state.names || []).slice(0, q);
    while (names.length < q) names.push("x" + (names.length + 1));
    var cols = rColumnNames(names);
    var L = [];
    L.push("# robumeta / clubSandwich reproduction of an Ahmadmeta rve-meta fit");
    L.push("# Generated " + (state.generated || new Date().toISOString()) + " by Ahmadmeta rve-meta " + (state.version || ""));
    var hier = state.model === "HIER";
    L.push("# Reference functions: robumeta::robu(modelweights = \"" + (hier ? "HIER" : "CORR") + "\", small = TRUE) and");
    L.push("# clubSandwich::coef_test(vcov = \"CR2\", test = \"Satterthwaite\").");
    L.push("# The app was validated against robumeta 2.1 and clubSandwich 0.7.0 (R 4.6.0,");
    L.push("# Windows x64, LC_COLLATE=C). Other platforms or a non-C collation of text");
    L.push("# cluster labels can change results in the last digits: Sys.setlocale(\"LC_COLLATE\", \"C\").");
    L.push("# If needed: install.packages(c(\"robumeta\", \"clubSandwich\"))");
    L.push("");
    L.push("library(robumeta)");
    L.push("library(clubSandwich)");
    L.push("");
    L.push("d <- data.frame(");
    // A numeric cluster column stays numeric so robu's as.factor() orders it
    // as the app does.
    var numericClusters = rows.every(function (r) { return typeof r.cluster === "number"; });
    L.push("  cluster = c(" + rows.map(function (r) { return numericClusters ? rNum(r.cluster) : rString(r.cluster); }).join(", ") + "),");
    L.push("  yi = c(" + rows.map(function (r) { return rNum(r.yi); }).join(", ") + "),");
    var viLine = "  vi = c(" + rows.map(function (r) { return rNum(r.vi); }).join(", ") + ")";
    L.push(viLine + (q ? "," : ""));
    for (var j = 0; j < q; j++) {
      L.push("  " + cols[j] + " = c(" + rows.map(function (r) { return rNum(r.X[j + 1]); }).join(", ") + ")" + (j < q - 1 ? "," : ""));
    }
    L.push(")");
    L.push("");
    if (q) {
      L.push("# Predictor labels as typed in the app (R column name = label)");
      L.push("predictor_labels <- c(" + cols.map(function (c, i) { return c + " = " + rString(names[i]); }).join(", ") + ")");
      L.push("");
    }
    var terms = cols.slice();
    if (state.centred && q) {
      L.push("# Predictors centred at their means: the intercept is the effect at the predictor means.");
      for (var c2 = 0; c2 < q; c2++) L.push("d$" + cols[c2] + "_c <- d$" + cols[c2] + " - mean(d$" + cols[c2] + ")");
      L.push("");
      terms = cols.map(function (c) { return c + "_c"; });
    }
    var formula = "yi ~ " + (q ? terms.join(" + ") : "1");
    L.push("fit <- robu(" + formula + ", data = d, studynum = cluster, var.eff.size = vi,");
    L.push(hier ? "            modelweights = \"HIER\", small = TRUE)"
      : "            modelweights = \"CORR\", rho = " + rNum(state.rho) + ", small = TRUE)");
    L.push("print(fit)");
    L.push("");
    L.push("ct <- coef_test(fit, vcov = \"CR2\", test = \"Satterthwaite\")");
    L.push("print(ct)");
    L.push("");
    L.push("sessionInfo()");
    return L.join("\n") + "\n";
  }

  // ----- Exports -------------------------------------------------------------------

  // A leading "-" counts only when the cell is not a number.
  function csvDangerous(s) { return /^[=+@\t\r]/.test(s) || (s.charAt(0) === "-" && isNaN(Number(s))); }
  function csvCell(v) {
    var s = (v == null) ? "" : String(v);
    // Formula guard: a leading ' is added before = + @ tab CR, and before - unless the cell is a number.
    if (csvDangerous(s)) s = "'" + s;
    return csvQuote(s);
  }
  function csvQuote(s) {
    // Quote boundary whitespace too: splitLine trims it from unquoted cells, so
    // " A" and "A" would merge into one cluster on re-import (B21, draft PR #420).
    if (/[",\n\r;]|^\s|\s$/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function coefficientNames(names, p, centred) {
    var out = [centred && p > 1 ? "(intercept: effect at predictor means)" : "(intercept)"];
    for (var j = 1; j < p; j++) out.push(names[j - 1] != null && names[j - 1] !== "" ? names[j - 1] : "x" + j);
    return out;
  }

  // state: { rawRows, names, rho, centred, means, fit, summary, kappa, warnings, parseInfo, buildInfo }
  function buildResult(st) {
    var p = st.fit.p;
    var cn = coefficientNames(st.names, p, st.centred);
    var bi = st.buildInfo || {};
    return {
      _schema: "allmeta.rve-meta.result.v2",
      software: {
        app: "Ahmadmeta rve-meta",
        version: bi.version || null,
        build_sha: bi.sha || null,
        url: "https://mahmood726-cyber.github.io/allmeta/rve-meta/",
        engine: "shared/rve.js (" + (st.model === "HIER" ? "HIER" : "CORR") + " working model, CR2 standard errors, Satterthwaite df)",
        validated_against: st.model === "HIER"
          ? "robumeta 2.1 robu(modelweights='HIER', small=TRUE); R 4.5.1 (hub/shared/tests/unit/rve-hier-r-validation.R)"
          : "robumeta 2.1 robu(modelweights='CORR', small=TRUE); clubSandwich 0.7.0 coef_test(vcov='CR2', test='Satterthwaite'); R 4.6.0 (Windows x64, LC_COLLATE=C)"
      },
      inputs: {
        working_model: st.model === "HIER" ? "HIER" : "CORR",
        rho: st.rho,
        predictor_names: cn.slice(1),
        centred: !!st.centred,
        predictor_means: st.centred ? st.means : null,
        delimiter: st.parseInfo ? st.parseInfo.delimiter : null,
        header_row: st.parseInfo ? st.parseInfo.header : null,
        vi_from_se: st.parseInfo ? st.parseInfo.seColumn : null,
        rows: st.rawRows.map(function (r) { return { cluster: r.cluster, yi: r.yi, vi: r.vi, x: r.X.slice(1) }; })
      },
      coefficients: st.summary.map(function (s, j) {
        return { term: cn[j], estimate: s.estimate, se: s.se, t: s.t, df: s.df, ci_lo: s.ci_lo, ci_hi: s.ci_hi, p: s.p };
      }),
      model: { k_effects: st.fit.k_total, m_clusters: st.fit.m_clusters, p_coefficients: p, tau2: st.fit.tau2, omega2: st.fit.omega2 != null ? st.fit.omega2 : null, rho: st.fit.rho, working_model: st.model === "HIER" ? "HIER" : "CORR", method: st.fit.method },
      conditioning: { kappa_XtWX: isFinite(st.kappa) ? st.kappa : null, threshold: KAPPA_THRESHOLD, ill_conditioned: st.kappa > KAPPA_THRESHOLD },
      warnings: st.warnings.slice(),
      fit: st.fit,
      summary: st.summary
    };
  }

  function toCoefficientCSV(res) {
    var L = [["term", "estimate", "se", "t", "df", "ci_lo", "ci_hi", "p"].join(",")];
    res.coefficients.forEach(function (c) {
      L.push([csvCell(c.term), c.estimate, c.se, c.t, c.df, c.ci_lo, c.ci_hi, c.p].map(String).join(","));
    });
    return L.join("\r\n") + "\r\n";
  }

  function toInputCSV(res) {
    var names = res.inputs.predictor_names;
    var L = [["cluster", "yi", "vi"].concat(names).map(csvCell).join(",")];
    // The formula guard must not merge two clusters on re-import (Codex #779: "\tA" and "'\tA"). A label that needs no
    // guard is written as it is, so "'=1+1" comes back as "'=1+1" however often the file is exported; a guarded
    // label takes as many apostrophes as it needs to stay apart from the others.
    var taken = Object.create(null), guarded = Object.create(null);
    res.inputs.rows.forEach(function (r) {
      var s = r.cluster == null ? "" : String(r.cluster);
      if (!csvDangerous(s)) taken[s] = true;
    });
    function clusterCell(label) {
      var s = label == null ? "" : String(label), out;
      if (!csvDangerous(s)) return csvQuote(s);
      if (!guarded[s]) {
        for (out = "'" + s; taken[out]; ) out = "'" + out;
        taken[out] = true; guarded[s] = out;
      }
      return csvQuote(guarded[s]);
    }
    res.inputs.rows.forEach(function (r) {
      L.push([clusterCell(r.cluster), r.yi, r.vi].concat(r.x).map(String).join(","));
    });
    return L.join("\r\n") + "\r\n";
  }

  function fmt(x, d) { return (typeof x === "number" && isFinite(x)) ? x.toFixed(d) : "NA"; }
  // As the page table: a coefficient whose SE is below 0.001 is printed with 4 significant digits.
  function fmtEst(x, d, se) {
    var a = Math.abs(se), m = Math.abs(x);
    if (!(typeof x === "number" && isFinite(x)) || !(a > 0 && a < 1e-3)) return fmt(x, d);
    if (x === 0) return "0";
    return (m >= 1e-3 && m < 1e5) ? String(+x.toPrecision(4)) : x.toExponential(3);
  }
  function mdCell(s) { return String(s).replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/[\r\n]+/g, " ").replace(/[<>]/g, function (c) { return c === "<" ? "&lt;" : "&gt;"; }); }
  function kappaText(k) { return isFinite(k) ? k.toExponential(2) : "infinite"; }

  function toReportMarkdown(res, today) {
    var m = res.model, L = [];
    L.push("# Robust variance estimation meta-regression (Ahmadmeta rve-meta)");
    L.push("");
    L.push("_Generated " + (today || new Date().toISOString().slice(0, 10)) + " with Ahmadmeta rve-meta" + (res.software.version ? " " + res.software.version : "") + (res.software.build_sha ? " (build " + res.software.build_sha.slice(0, 7) + ")" : "") + ", " + res.software.url + "._");
    L.push("");
    L.push("## Methods");
    L.push("");
    var q = m.p_coefficients - 1;
    var hier = m.working_model === "HIER";
    L.push("Dependent effect sizes were synthesised with robust variance estimation (Hedges, Tipton and Johnson 2010) using " +
      (hier ? "the hierarchical-effects (HIER) working model. The between-cluster variance \u03c4\u00b2 and the within-cluster variance \u03c9\u00b2 were estimated with the method-of-moments estimators of the HIER model, and effects were weighted by 1/(v + \u03c4\u00b2 + \u03c9\u00b2). "
        : "the correlated-effects (CORR) working model with an assumed within-cluster correlation of \u03c1 = " + m.rho + ". " +
      "The between-cluster variance \u03c4\u00b2 was estimated with the method-of-moments estimator of the CORR model. ") +
      "Standard errors used the CR2 bias-reduced small-sample correction with Satterthwaite degrees of freedom for each coefficient (Tipton 2015), and 95% confidence intervals and p-values used the Student t distribution with those degrees of freedom. " +
      (q ? "The model included " + q + " predictor" + (q > 1 ? "s" : "") + " (" + res.inputs.predictor_names.join(", ") + ") and an intercept" + (res.inputs.centred ? "; predictors were centred at their means, so the intercept is the expected effect at the predictor means" : "") + ". " : "The model was intercept-only. ") +
      "This corresponds to robumeta::robu(modelweights = \"" + (hier ? "HIER" : "CORR") + "\", small = TRUE) and clubSandwich::coef_test(vcov = \"CR2\", test = \"Satterthwaite\") in R; an R script reproducing this fit can be exported from the app.");
    L.push("");
    L.push("## Results");
    L.push("");
    L.push("k = " + m.k_effects + " effect sizes in m = " + m.m_clusters + " clusters; \u03c4\u00b2 = " + fmt(m.tau2, 4) + (hier ? "; \u03c9\u00b2 = " + fmt(m.omega2, 4) : "; \u03c1 = " + m.rho) + "; condition number \u03ba\u2082(X\u1d40WX) = " + kappaText(res.conditioning.kappa_XtWX) + ".");
    L.push("");
    L.push("| Term | Estimate | SE (CR2) | t | df (Satterthwaite) | 95% CI | p |");
    L.push("|---|---:|---:|---:|---:|---|---:|");
    res.coefficients.forEach(function (c) {
      L.push("| " + mdCell(c.term) + " | " + fmtEst(c.estimate, 4, c.se) + " | " + fmtEst(c.se, 4, c.se) + " | " + fmt(c.t, 2) + " | " + fmt(c.df, 2) + " | " + fmtEst(c.ci_lo, 4, c.se) + " to " + fmtEst(c.ci_hi, 4, c.se) + " | " + (c.p < 0.001 ? "<0.001" : fmt(c.p, 3)) + " |");
    });
    if (res.warnings.length) {
      L.push("");
      L.push("**Warnings:**");
      res.warnings.forEach(function (w) { L.push("- " + mdCell(w)); });
    }
    L.push("");
    L.push("## Input data");
    L.push("");
    var names = res.inputs.predictor_names;
    L.push("| cluster | yi | vi" + names.map(function (n) { return " | " + mdCell(n); }).join("") + " |");
    L.push("|---|---:|---:" + names.map(function () { return "|---:"; }).join("") + "|");
    res.inputs.rows.forEach(function (r) {
      L.push("| " + mdCell(r.cluster) + " | " + r.yi + " | " + r.vi + r.x.map(function (v) { return " | " + v; }).join("") + " |");
    });
    L.push("");
    L.push("## References");
    L.push("");
    L.push("- Hedges LV, Tipton E, Johnson MC. Robust variance estimation in meta-regression with dependent effect size estimates. Res Synth Methods. 2010;1(1):39-65. doi:10.1002/jrsm.5");
    L.push("- Tipton E. Small sample adjustments for robust variance estimation with meta-regression. Psychol Methods. 2015;20(3):375-393. doi:10.1037/met0000011");
    L.push("");
    return L.join("\n");
  }

  var api = {
    KAPPA_THRESHOLD: KAPPA_THRESHOLD,
    parseStudies: parseStudies,
    sniffDelimiter: sniffDelimiter,
    splitLine: splitLine,
    kappaXtWX: kappaXtWX,
    xtwx: xtwx,
    centreRows: centreRows,
    rString: rString,
    rColumnNames: rColumnNames,
    toRScript: toRScript,
    coefficientNames: coefficientNames,
    buildResult: buildResult,
    toCoefficientCSV: toCoefficientCSV,
    toInputCSV: toInputCSV,
    toReportMarkdown: toReportMarkdown,
    RHO_GRID: RHO_GRID,
    rhoSensitivity: rhoSensitivity,
    toRhoSensitivityCSV: toRhoSensitivityCSV,
    rhoTipping: rhoTipping,
    toRhoTippingRScript: toRhoTippingRScript,
    kappaText: kappaText
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmRVEExtras = api;
})(typeof window !== "undefined" ? window : globalThis);
