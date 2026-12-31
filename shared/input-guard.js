/* shared/input-guard.js - refuse a pasted "label, estimate, SE" table that the page's positional reader would misread.
 *
 * Several pages read a table by position (the last two fields are the estimate and the SE) and skip a header line without
 * looking at it. So columns in the order SE, Effect; a variance under an SE heading; extra columns; a CI written as one cell
 * ("0.1 to 0.5"); a percentage or a thousands separator in a numeric cell were all read silently, with the wrong numbers.
 * check() looks at the headings and the last two cells of each row and returns what it would not read safely. It never
 * guesses a fix: the caller shows the problems and pools nothing. Found by the 30 Dec 2026 input-handling sweep.
 *
 *   AlmInputGuard.check(text) -> { problems: [string], header: [string] | null }
 */
(function (global) {
  "use strict";
  var NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  var ROLE = [
    ["se", /^(se|sei|s\.?e\.?|se\s*\(.*\)|std\.?\s*err(or)?|standard\s*error|sd\s*error)$/i],
    ["variance", /^(var|variance|vi|v|se\s*\^?2|se2|squared\s*se)$/i],
    ["sd", /^(sd|std\.?\s*dev(iation)?|standard\s*deviation)$/i],
    ["ratio", /^(or|rr|hr|irr|odds\s*ratio|risk\s*ratio|rate\s*ratio|hazard\s*ratio)$/i],
    ["limit", /(^|\W)(ci|conf|confidence|lower|upper|lo|hi|ll|ul|limit|bound)(\W|$)/i],
    ["effect", /^(est|estimate|effect|effect\s*size|yi|te|y|d|g|smd|md|rd|logor|logrr|loghr|ln\s*(or|rr|hr)|log\s*(or|rr|hr)|log\s*(odds|risk|hazard|rate)\s*ratio|fisher'?s?\s*z|z)$/i]
  ];
  function roleOf(h) { var s = String(h).trim(); for (var i = 0; i < ROLE.length; i++) if (ROLE[i][1].test(s)) return ROLE[i][0]; return null; }
  function split(line) {
    var t = line.split(/\s*\t\s*/); if (t.length >= 3) return t;
    return line.split(/\s*,\s*/);
  }
  function check(text, opts) {
    var o = opts || {}, expect = o.columns || 3, problems = [], header = null;
    var lines = String(text == null ? "" : text).replace(/^\uFEFF/, "").split(/\r?\n/);
    var rows = [];
    lines.forEach(function (raw, i) { var l = raw.trim(); if (l && l.charAt(0) !== "#") rows.push({ n: i + 1, l: l }); });
    if (!rows.length) return { problems: problems, header: header };
    var semi = rows.filter(function (r) { return r.l.indexOf(";") >= 0 && r.l.indexOf(",") < 0 && r.l.indexOf("\t") < 0; });
    if (semi.length) problems.push("Line " + semi[0].n + ": the fields are separated by semicolons. Use commas or tabs between the columns, and a decimal point (not a comma) inside a number.");
    var first = split(rows[0].l);
    var isHeader = first.length >= 2 && !first.slice(1).some(function (c) { return NUM.test(c.trim()); });
    var body = rows;
    if (isHeader) {
      header = first.map(function (c) { return c.trim(); });
      body = rows.slice(1);
      var roles = header.map(roleOf);
      if (header.length > expect) problems.push("Line " + rows[0].n + ": the table has " + header.length + " columns (" + header.join(", ") + "). This page reads exactly " + (expect === 3 ? "label, estimate, SE" : expect + " columns") + ". Remove the other columns so none can be read as the estimate or the SE.");
      var iSE = roles.indexOf("se"), iEff = roles.indexOf("effect");
      if (header.length === expect) {
        if (iSE >= 0 && iEff >= 0 && iSE < iEff) problems.push("Line " + rows[0].n + ": the headings put the SE (\"" + header[iSE] + "\") before the estimate (\"" + header[iEff] + "\"). This page reads the last two columns as estimate, then SE, so they would be swapped. Reorder the columns.");
        if (roles[expect - 1] === "sd") problems.push("Line " + rows[0].n + ": the last column (\"" + header[expect - 1] + "\") is a standard deviation, not a standard error (SE = SD / sqrt(n)). This page needs the standard error.");
        if (roles[expect - 2] === "variance" || roles[expect - 2] === "sd" || roles[expect - 2] === "se") problems.push("Line " + rows[0].n + ": the estimate column (\"" + header[expect - 2] + "\") is named as a " + (roles[expect - 2] === "se" ? "standard error" : roles[expect - 2] === "sd" ? "standard deviation" : "variance") + ", not an effect estimate.");
        if (roles[expect - 1] === "variance") problems.push("Line " + rows[0].n + ": the last column (\"" + header[expect - 1] + "\") is a variance. This page needs the standard error (the square root of the variance).");
        if (roles[expect - 2] === "ratio") problems.push("Line " + rows[0].n + ": the estimate column (\"" + header[expect - 2] + "\") is a ratio on its natural scale. This page pools on the log scale: give the log of the ratio and the SE of that log.");
        if (roles.indexOf("limit") >= 0) problems.push("Line " + rows[0].n + ": a column (\"" + header[roles.indexOf("limit")] + "\") holds confidence limits. This page needs an estimate and its standard error, not limits; the SE is not worked out from limits here.");
      }
    }
    body.forEach(function (r) {
      var f = split(r.l); if (f.length < 3) return;
      var est = f[f.length - 2].trim(), se = f[f.length - 1].trim();
      var YEAR = /^(1[89]|20)\d\d$/, p3 = f.length > 3 ? f[f.length - 3].trim() : "", p4 = f.length > 4 ? f[f.length - 4].trim() : "";
      if (NUM.test(p3) && NUM.test(p4) && !YEAR.test(p3)) problems.push("Line " + r.n + ": two numbers come before the estimate (" + p4 + ", " + p3 + "). They may be a decimal comma split in two (0,25 is read as 0 and 25) or extra columns; only the last two fields are read, as estimate " + est + " and SE " + se + ". Use a decimal point and exactly label, estimate, SE.");
      // An SE that is a year or a sample size: the real SE is further left. 0.4 with "SE" 2020 or 100 is not a study's precision.
      if (NUM.test(est) && NUM.test(se) && Number(se) >= 30 && Number(se) > 20 * Math.max(1, Math.abs(Number(est))) && /^\d+$/.test(se)) problems.push("Line " + r.n + ": the standard error " + se + " is a whole number far larger than the estimate " + est + ", which looks like a year or a sample size read from an extra column. Remove extra columns, or put the estimate and its SE last.");
      if (opts && opts.cellsHandled) return; // the page reads each row by itself and names every row it cannot use (a bad cell is never pooled), so only the table-wide problems stop it
      [["estimate", est], ["SE", se]].forEach(function (p) {
        if (p[1] === "" || NUM.test(p[1])) return;
        problems.push("Line " + r.n + ": the " + p[0] + " cell \"" + p[1] + "\" is not a plain number" + (/%/.test(p[1]) ? " (a percentage is not a proportion; give 0.45 for 45%)" : /\d\s*(to|-|\u2013|,)\s*\d|\(/.test(p[1]) ? " (a range or a bracketed value cannot be read as one number)" : "") + ".");
      });
    });
    return { problems: problems.slice(0, 8), header: header };
  }
  var api = { check: check, roleOf: roleOf };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmInputGuard = api;
})(typeof window !== "undefined" ? window : globalThis);
