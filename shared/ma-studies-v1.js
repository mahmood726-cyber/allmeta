/* shared/ma-studies-v1.js — canonical helper for the Ahmadmeta cross-tool bus.
 *
 * Contract: see shared/ma-studies-v1.md
 *
 * Drop-in: <script src="../shared/ma-studies-v1.js"></script>
 * Then read with:    const studies = MaStudies.read();
 *      write with:   MaStudies.write(studies);
 *      merge with:   MaStudies.merge(newStudies);
 *
 * This module is ADDITIVE. Apps that currently roll their own read/write block
 * continue to work; adoption is opt-in and per-app. The shared helper exists
 * so that future apps don't reinvent the contract and so the contract has a
 * single canonical implementation to audit.
 */
(function (global) {
  "use strict";

  var KEY = "ma-studies-v1";
  var SCHEMA = "ma-studies-v1";
  var Z975 = 1.959963984540054; // 2-sided 95 % normal quantile

  // ----- Validation -------------------------------------------------------

  function isFiniteNumber(x) {
    return typeof x === "number" && Number.isFinite(x);
  }

  function validateStudy(s, i) {
    var errs = [];
    if (s === null || typeof s !== "object") {
      return ["row " + i + ": not an object"];
    }
    if (typeof s.label !== "string" || s.label.length === 0) {
      errs.push("row " + i + ": label must be a non-empty string");
    }
    if (!isFiniteNumber(s.est)) {
      errs.push("row " + i + ": est must be a finite number");
    }
    if (!isFiniteNumber(s.se) || s.se <= 0) {
      errs.push("row " + i + ": se must be a finite positive number");
    }
    return errs;
  }

  function validate(payload) {
    var errors = [];
    if (payload === null || typeof payload !== "object") {
      return { ok: false, errors: ["payload is not an object"] };
    }
    if (payload._schema !== SCHEMA) {
      errors.push("_schema must equal " + JSON.stringify(SCHEMA));
    }
    if (typeof payload._savedAt !== "string") {
      errors.push("_savedAt must be an ISO 8601 string");
    }
    if (!Array.isArray(payload.studies)) {
      errors.push("studies must be an array");
      return { ok: false, errors: errors };
    }
    for (var i = 0; i < payload.studies.length; i++) {
      var e = validateStudy(payload.studies[i], i);
      for (var j = 0; j < e.length; j++) errors.push(e[j]);
    }
    return { ok: errors.length === 0, errors: errors };
  }

  // ----- Normalisation ----------------------------------------------------

  function normalizeStudy(s, i) {
    return {
      label: s && typeof s.label === "string" && s.label.length
        ? s.label
        : "Study " + (i + 1),
      est: s && isFiniteNumber(s.est) ? s.est : null,
      se: s && isFiniteNumber(s.se) && s.se > 0 ? s.se : null,
      moderator: s && isFiniteNumber(s.moderator) ? s.moderator : null,
      group: s && typeof s.group === "string" && s.group.length ? s.group : null,
      year: s && isFiniteNumber(s.year) ? s.year : null,
      // Optional analysis scale of (est, se): OR/RR/HR/RD/MD/SMD, or null when a
      // legacy producer didn't tag it. Carried through so consumers can run the
      // measureConsistency() guard (the §10.4 mixed-measure check) instead of
      // silently pooling log-OR with log-RR. Additive: omitting it is fine.
      measure: s && typeof s.measure === "string" && s.measure.length ? s.measure : null,
    };
  }

  function dropPoisoned(studies) {
    var out = [];
    for (var i = 0; i < studies.length; i++) {
      var s = studies[i];
      if (s && isFiniteNumber(s.est) && isFiniteNumber(s.se) && s.se > 0) {
        out.push(s);
      }
    }
    return out;
  }

  function buildEnvelope(studies) {
    var clean = dropPoisoned((studies || []).map(normalizeStudy));
    return {
      _schema: SCHEMA,
      _savedAt: new Date().toISOString(),
      studies: clean,
    };
  }

  // ----- Storage I/O ------------------------------------------------------

  function _hasStorage() {
    try {
      return typeof global.localStorage !== "undefined" && global.localStorage !== null;
    } catch (_) {
      return false;
    }
  }

  function _busWarning(reason) {
    if (global.console && typeof global.console.warn === "function") global.console.warn(reason);
    if (global.Toast && typeof global.Toast.show === "function") global.Toast.show(reason, "warn");
  }

  function _readState() {
    if (!_hasStorage()) return { studies: [], error: "Storage unavailable" };
    try {
      var raw = global.localStorage.getItem(KEY);
      if (!raw) return { studies: [] };
      var p = JSON.parse(raw);
      if (p && p._schema && p._schema !== SCHEMA) return { studies: [], error: "Unsupported study bus schema: " + p._schema };
      if (p && p._schema === SCHEMA && Array.isArray(p.studies)) return { studies: p.studies };
    } catch (_) { /* not JSON: nothing in it can be read by any page */ }
    return { studies: [], error: "The saved shared studies are damaged and cannot be read; saving studies again replaces them.", damaged: true };
  }

  function read() {
    var state = _readState();
    if (state.error) _busWarning(state.error);
    return state.studies;
  }

  // overwrite:true explicitly replaces an unreadable/unsupported envelope.
  function write(studies, opts) {
    if (!_hasStorage()) return false;
    var state = _readState();
    if (state.error && !state.damaged && !(opts && opts.overwrite === true)) { _busWarning(state.error); return false; }
    // Mixed measures are stored with a warning, not refused: Extract, Review project and Forest plot read them back and
    // name the mix there, and a refused write would leave the previous studies on the bus for the next page to open.
    var consistency = measureConsistency(studies || []);
    if (!consistency.ok) _busWarning("These studies use different measures (" + consistency.measures.join(", ") + "). Do not pool them together.");
    var env = buildEnvelope(studies);
    try {
      global.localStorage.setItem(KEY, JSON.stringify(env));
      return true;
    } catch (_) {
      return false;
    }
  }

  function merge(studies, opts) {
    var state = _readState();
    if (state.error && !state.damaged && !(opts && opts.overwrite === true)) { _busWarning(state.error); return false; }
    var seen = new Set();
    var combined = state.studies.concat(studies || []).filter(function (s) {
      if (!s) return true;
      var key = JSON.stringify([s.label, s.est, s.se, s.measure || null]);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (!write(combined, opts)) return false;
    return read().length;
  }

  function clear() {
    if (!_hasStorage()) return;
    try { global.localStorage.removeItem(KEY); } catch (_) {}
  }

  // ----- Scale helpers ----------------------------------------------------

  /** Two-sided normal quantile of a confidence level in per cent (90 -> 1.6449); null outside (0, 99.9999]. */
  function zForLevel(level) {
    if (level === 95) return Z975;
    if (!isFiniteNumber(level) || !(level > 0 && level <= 99.9999)) return null;
    // Newton steps on Phi(z) - 1/2 = phi(z) (z + z^3/3 + z^5/15 + ...) = level/200.
    var z = 1.5, i, j;
    for (i = 0; i < 60; i++) {
      var phi = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI), term = z, sum = z;
      for (j = 3; term > 1e-17 * sum; j += 2) { term *= z * z / j; sum += term; }
      var step = (phi * sum - level / 200) / phi;
      z -= Math.max(-0.5, Math.min(0.5, step));
      if (Math.abs(step) < 1e-14) break;
    }
    return z;
  }

  /**
   * Build {est, se} from a point estimate + CI (95 % unless `level`, in per cent, says otherwise).
   *   scale = "ratio"  → est = ln(point), se = (ln(hi) - ln(lo)) / (2 * Z975)
   *   scale = "linear" → est = point,     se = (hi - lo) / (2 * Z975)
   * Returns null if any input is non-finite, if hi ≤ lo, if the point lies outside [lo, hi] (limits that cannot
   * belong to that estimate), or for "ratio" if point ≤ 0.
   */
  function fromCI(point, lo, hi, scale, level) {
    var z = zForLevel(level == null ? 95 : level);
    if (z === null) return null;
    if (!isFiniteNumber(point) || !isFiniteNumber(lo) || !isFiniteNumber(hi)) return null;
    if (hi <= lo) return null;
    if (point < lo || point > hi) return null;
    if (scale === "ratio") {
      if (point <= 0 || lo <= 0 || hi <= 0) return null;
      return {
        est: Math.log(point),
        se: (Math.log(hi) - Math.log(lo)) / (2 * z),
      };
    }
    return {
      est: point,
      se: (hi - lo) / (2 * z),
    };
  }

  /** Back-transform a log effect to the natural ratio scale. */
  function toRatio(est) {
    return isFiniteNumber(est) ? Math.exp(est) : null;
  }

  /**
   * measureConsistency(studies) — the §10.4 guard the suite was missing.
   * Pooling studies on different effect measures (e.g. log-OR with log-RR)
   * silently mixes analysis scales and is invalid (Cochrane Handbook §10.2).
   * This inspects the optional per-study `measure` tags and returns:
   *   { ok, measures:[distinct...], mixed:boolean, untagged:count, n }
   * `ok` is false ONLY when two or more DIFFERENT measures are present
   * (genuine mixing). Untagged legacy rows never make `ok` false on their
   * own — they are reported via `untagged` so a caller can warn, matching the
   * "unknown-measure legacy warns, never blocks" rule.
   */
  function measureConsistency(studies) {
    var s = Array.isArray(studies) ? studies : read();
    var seen = {}, untagged = 0;
    for (var i = 0; i < s.length; i++) {
      var m = s[i] && typeof s[i].measure === "string" && s[i].measure.length ? s[i].measure : null;
      if (m) seen[m] = true; else untagged++;
    }
    var measures = Object.keys(seen).sort();
    return {
      ok: measures.length <= 1,
      measures: measures,
      mixed: measures.length > 1,
      untagged: untagged,
      n: s.length,
    };
  }

  // ----- CSV interop ------------------------------------------------------

  // Preserve quoted whitespace; tolerate padding around unquoted fields.
  // A quote inside a name (5" tube, Smith "Tom") is part of the name, as spreadsheets read it. Only a quote that
  // is never closed rejects the line, because the commas after it cannot be placed.
  function _splitCSVLine(line) {
    // After a closing quote, blanks up to the next comma are padding; anything else belongs to the field.
    function moreText(l, k) { var end = l.indexOf(",", k); return l.slice(k, end < 0 ? l.length : end).trim() !== ""; }
    var parts = [], field = "", quoted = false, inQuotes = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line.charAt(i);
      if (inQuotes) {
        if (ch === '"') {
          if (line.charAt(i + 1) === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else field += ch;
      } else if (ch === ",") {
        parts.push(quoted ? field : field.trim());
        field = "";
        quoted = false;
      } else if (ch === '"' && !quoted && !field.trim()) {
        field = "";
        quoted = inQuotes = true;
      } else if (!quoted || moreText(line, i)) field += ch;
    }
    if (inQuotes) return null;
    parts.push(quoted ? field : field.trim());
    return parts;
  }

  /**
   * Parse a permissive CSV of `label, est, se[, year[, group[, moderator]]]`.
   * Blank lines and lines starting with `#` are ignored.
   * Numeric fields with European-decimal-style commas inside quoted cells are
   * NOT supported (matches the rest of the suite — see lessons.md).
   */
  var _SD = /^(sd|std\.?\s*dev(iation)?|standard\s*deviation)$/i, _VAR = /^(var|variance|vi|v|se\s*\^?2|se2|squared\s*se)$/i, _SE = /^(se|sei|s\.?e\.?|std\.?\s*err(or)?|standard\s*error)$/i;
  function _headingProblem(p) {
    var h1 = String(p[1]).trim(), h2 = String(p[2]).trim();
    if (_SE.test(h1) && !_SE.test(h2)) return "the second column (\"" + h1 + "\") is a standard error: this reader takes label, estimate, SE in that order";
    if (_SD.test(h2)) return "the third column (\"" + h2 + "\") is a standard deviation, not a standard error (SE = SD / sqrt(n))";
    if (_VAR.test(h2)) return "the third column (\"" + h2 + "\") is a variance: the standard error is needed (its square root)";
    if (_SD.test(h1) || _VAR.test(h1)) return "the second column (\"" + h1 + "\") is named as a spread, not an estimate";
    return "";
  }
  function _emptyWith(rows) { var r = []; r.refused = rows.refused; return r; }
  function parseCSV(text) {
    if (typeof text !== "string") return [];
    var lines = text.split(/\r?\n/);
    var rows = [];
    var numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/, seenRecord = false;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line || line.charAt(0) === "#") continue;
      var parts = _splitCSVLine(line);
      if (!parts || parts.length < 3) continue;
      // A typographic minus (U+2212, en dash) in front of a number is a minus sign: read as one, not as text that drops the row.
      parts[1] = parts[1].replace(/^(\s*)[\u2212\u2013]/, "$1-"); parts[2] = parts[2].replace(/^(\s*)[\u2212\u2013]/, "$1-");
      var firstRecord = !seenRecord; seenRecord = true;
      if (!numeric.test(parts[1].trim()) || !numeric.test(parts[2].trim())) {
        // A heading row (the first record) is skipped, but read first: a table whose headings say the columns are not label, est, se
        // would otherwise be pooled by position. Any later row that is not numeric is listed in rows.skipped, not dropped without a trace.
        // A first record holding digits ("1-Mar", "NA" is not) is a value that failed to read, not a heading: listed, not skipped unread.
        if (firstRecord && /\d/.test(parts[1] + parts[2])) (rows.skipped = rows.skipped || []).push({ line: i + 1, text: line });
        else if (firstRecord) { var why = _headingProblem(parts); if (why) { var empty = []; empty.refused = why; return empty; } }
        else (rows.skipped = rows.skipped || []).push({ line: i + 1, text: line });
        continue;
      }
      var est = Number(parts[1]);
      var se = Number(parts[2]);
      if (!isFiniteNumber(est) || !isFiniteNumber(se) || se <= 0) { (rows.skipped = rows.skipped || []).push({ line: i + 1, text: line }); continue; }
      var year = parts.length > 3 && parts[3].length ? (numeric.test(parts[3].trim()) ? Number(parts[3]) : (((rows.badFields = rows.badFields || []).push({ line: i + 1, field: "year", text: parts[3] })), null)) : null;
      var group = parts.length > 4 && parts[4].length ? parts[4] : null;
      var moderator = parts.length > 5 && parts[5].length ? (numeric.test(parts[5].trim()) ? Number(parts[5]) : (((rows.badFields = rows.badFields || []).push({ line: i + 1, field: "moderator", text: parts[5] })), null)) : null;
      rows.push({
        label: parts[0] || ("Study " + (rows.length + 1)),
        est: est,
        se: se,
        year: isFiniteNumber(year) ? year : null,
        group: group,
        moderator: isFiniteNumber(moderator) ? moderator : null,
      });
    }
    return rows;
  }

  function _csvQuote(s) {
    if (s == null) return "";
    var x = String(s).replace(/[\r\n]+/g, " "); // one study per line: the reader splits lines first
    return /[,"]|^\s*#|^\s|\s$/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x;
  }

  function toCSV(studies) {
    var lines = ["label,est,se,year,group,moderator"];
    var s = studies || [];
    for (var i = 0; i < s.length; i++) {
      lines.push([
        _csvQuote(s[i].label),
        s[i].est,
        s[i].se,
        s[i].year == null ? "" : s[i].year,
        _csvQuote(s[i].group),
        s[i].moderator == null ? "" : s[i].moderator,
      ].join(","));
    }
    return lines.join("\n") + "\n";
  }

  // ----- Textarea I/O helpers --------------------------------------------

  /**
   * Parse a textarea value whose lines are CSV in one of these formats:
   *   "label, est, se[, year[, group[, moderator]]]"   (format: "label-est-se")
   *   "est, se[, label]"                                (format: "est-se-label")
   *   "est, se, label[, moderator]"                     (format: "est-se-label-mod")
   * A seventh column carries measure. In estimate-first exports, columns
   * four through six are moderator, year, group; legacy short rows still work.
   * Invalid required numeric fields are reported in the returned array's skipped list.
   */
  function studiesFromTextarea(text, format) {
    if (typeof text !== "string") return [];
    var lines = text.split(/\r?\n/), rows = [];
    var fmt = format || "label-est-se";
    function number(v) {
      var token = String(v == null ? "" : v).trim().replace(/\u2212/g, "-");
      return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(token) ? Number(token) : NaN;
    }
    function optional(v) { var n = number(v); return isFiniteNumber(n) ? n : null; }
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i], start = i + 1;
      if (!line.trim() || /^\s*#/.test(line)) continue;
      var parts = _splitCSVLine(line);
      while (!parts && i + 1 < lines.length) { line += "\n" + lines[++i]; parts = _splitCSVLine(line); }
      if (!parts || parts.length < 2) {
        (rows.skipped = rows.skipped || []).push({ line: start, text: line, reason: "Incomplete CSV record" });
        continue;
      }
      var label, est, se, mod = null, group = null, year = null, measure = null;
      if (fmt === "est-se-label" || fmt === "est-se-label-mod") {
        est = number(parts[0]); se = number(parts[1]);
        // Seven-column exports carry optional metadata; older label-last input may contain unquoted commas.
        label = fmt === "est-se-label" && parts.length !== 7 ? parts.slice(2).filter(Boolean).join(", ") : parts[2];
        if (fmt === "est-se-label-mod" || parts.length === 7) mod = optional(parts[3]);
        if (parts.length === 7) { year = optional(parts[4]); group = parts[5] || null; measure = parts[6] || null; }
      } else {
        label = parts[0]; est = number(parts[1]); se = number(parts[2]);
        year = optional(parts[3]); group = parts[4] || null; mod = optional(parts[5]); measure = parts[6] || null;
      }
      if (!isFiniteNumber(est) || !isFiniteNumber(se) || se <= 0) {
        if (rows.length || start > 1 || /\d/.test(line)) (rows.skipped = rows.skipped || []).push({ line: start, text: line, reason: "Estimate and positive SE must be finite numeric tokens (no commas or percent signs)" });
        continue;
      }
      var row = { label: label || ("Study " + (rows.length + 1)), est: est, se: se, moderator: mod, group: group, year: year };
      if (measure) row.measure = measure;
      rows.push(row);
    }
    return rows;
  }

  /**
   * A study name as it can stand first on a "label, est, se" line. Every page reads a line that starts with "#" as
   * a comment, so "#4 Trial, -0.3, 0.1" was skipped and the study left out of the analysis: the "#" is dropped
   * instead of the study. `noComma` is for pages whose reader has no way to keep a comma inside a name.
   */
  function lineLabel(label, noComma) {
    var s = String(label == null ? "" : label).replace(/[\r\n]+/g, " ");
    if (noComma) s = s.replace(/\s*,\s*/g, " ").trim();
    return /^\s*#/.test(s) ? (s.replace(/^[\s#]+/, "") || "Study") : s;
  }

  /** Inverse of studiesFromTextarea: serialise studies → textarea text. */
  function textareaFromStudies(studies, format) {
    var fmt = format || "label-est-se";
    // Unlike the line-only CSV exporter, textarea records preserve embedded newlines.
    function quote(v) {
      if (v == null) return "";
      var x = String(v);
      return /[,"\r\n]|^\s*#|^\s|\s$/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x;
    }
    return (studies || []).map(function (r) {
      var cols = fmt === "est-se-label" || fmt === "est-se-label-mod"
        ? [r.est, r.se, r.label, r.moderator, r.year, r.group, r.measure]
        : [r.label, r.est, r.se, r.year, r.group, r.moderator, r.measure];
      if ((fmt === "est-se-label" || fmt === "est-se-label-mod") && !r.measure) {
        cols = [r.est, r.se, r.label];
        if (fmt === "est-se-label-mod" && r.moderator != null) cols.push(r.moderator);
      }
      while (cols.length > 3 && cols[cols.length - 1] == null) cols.pop();
      return cols.map(quote).join(", ");
    }).join("\n");
  }

  // ----- TruthCert receipt -----------------------------------------------

  // SubtleCrypto-backed HMAC-SHA-256 over the canonical bus envelope.
  // Key sourcing rules (encode the lesson from .claude/rules/lessons.md
  // "Cryptography / Signing"):
  //   1. NEVER use any field of the bundle itself (cert_id, _savedAt) as the
  //      key — that would let anyone seeing the output forge a signature.
  //   2. Key must come from outside the bundle: a localStorage user-set key
  //      (under "truthcert-hmac-key", set by the user via Settings panel),
  //      or — for tests — an explicit `opts.key` argument.
  //   3. If no key is available, FAIL CLOSED — emit `{ ok: false, error: "no key" }`
  //      rather than a placeholder signature. Placeholders are a security bug.

  function _utf8(s) {
    return new TextEncoder().encode(s);
  }
  function _bytesToHex(buf) {
    var b = new Uint8Array(buf);
    var hex = "";
    for (var i = 0; i < b.length; i++) {
      var x = b[i].toString(16);
      hex += (x.length === 1 ? "0" : "") + x;
    }
    return hex;
  }
  function _hasSubtle() {
    return typeof global.crypto !== "undefined"
      && typeof global.crypto.subtle !== "undefined"
      && typeof global.crypto.subtle.importKey === "function";
  }
  // Deep-canonicalize: sort keys recursively so any reorder of fields by
  // a JSON encoder produces the same byte sequence. Note: JSON.stringify's
  // second-arg "allow-list of keys" filter is RECURSIVE and would silently
  // drop study fields like est/se/label (not in the top-level list) —
  // catastrophic for a signature, since tampering est would then produce the
  // same MAC. Use this canonical form instead.
  function _canonicalize(obj) {
    if (obj === null || typeof obj !== "object") return obj;
    if (Array.isArray(obj)) return obj.map(_canonicalize);
    var keys = Object.keys(obj).sort();
    var out = {};
    for (var i = 0; i < keys.length; i++) {
      out[keys[i]] = _canonicalize(obj[keys[i]]);
    }
    return out;
  }

  /**
   * Build and HMAC-sign a TruthCert receipt of the current bus state (or a
   * caller-supplied study list). Returns a Promise resolving to:
   *   { ok: true,  receipt: { _schema, _signedAt, studies, signature, alg, keyHint } }
   *   { ok: false, error: "<reason>" }
   *
   * The HMAC key (raw UTF-8 bytes) is taken in this order:
   *   1. `opts.key` (explicit override; tests, CLI tools)
   *   2. localStorage "truthcert-hmac-key" (browser; user-configured)
   *   3. NONE → fail closed.
   *
   * `keyHint` is the SHA-256 of the key truncated to 8 hex chars — enough to
   * identify which key was used without leaking it.
   */
  async function toTruthCert(studiesOrOpts, maybeOpts) {
    var opts = (maybeOpts && typeof maybeOpts === "object") ? maybeOpts
             : (studiesOrOpts && typeof studiesOrOpts === "object" && !Array.isArray(studiesOrOpts) ? studiesOrOpts : {});
    var studies = Array.isArray(studiesOrOpts) ? studiesOrOpts : read();

    if (!_hasSubtle()) return { ok: false, error: "WebCrypto SubtleCrypto unavailable" };

    var keyBytes = null;
    if (opts && typeof opts.key === "string" && opts.key.length > 0) {
      keyBytes = _utf8(opts.key);
    } else if (_hasStorage()) {
      try {
        var k = global.localStorage.getItem("truthcert-hmac-key");
        if (k && k.length > 0) keyBytes = _utf8(k);
      } catch (_) { /* ignore */ }
    }
    if (!keyBytes || keyBytes.length === 0) {
      return { ok: false, error: "no HMAC key — set 'truthcert-hmac-key' in localStorage or pass opts.key" };
    }

    var env = buildEnvelope(studies);
    // 2026-05-25: include AlmBuildInfo (app/version/sha/builtAt) in the SIGNED
    // payload so receipts are tamper-evident about WHICH code produced them.
    // Reviewers months later can replay against the exact commit, not against
    // whatever the latest main branch happens to compute.
    var producedBy = (typeof global.AlmBuildInfo === "object" && global.AlmBuildInfo)
      ? {
          app: String(global.AlmBuildInfo.app || "allmeta"),
          version: String(global.AlmBuildInfo.version || "unknown"),
          sha: String(global.AlmBuildInfo.sha || "unknown"),
          builtAt: String(global.AlmBuildInfo.builtAt || ""),
        }
      : { app: "allmeta", version: "unknown", sha: "unknown", builtAt: "" };
    // Canonical message: deep-sorted keys so the same envelope signs to the
    // same MAC byte-for-byte, regardless of input field order. Studies are
    // already in caller order; their internal field order is canonicalized.
    var payload = {
      _schema: env._schema,
      _signedAt: new Date().toISOString(),
      producedBy: producedBy,
      studies: env.studies,
    };
    // Optional caller-supplied block folded into the SIGNED message (e.g. a
    // dual-engine concordance: JS vs live metafor). Tamper-evident — altering it
    // after signing breaks the MAC. Only included when present, so older receipts
    // (and verification of them) are unaffected.
    if (opts && opts.extra !== undefined) payload.extra = opts.extra;
    var msg = JSON.stringify(_canonicalize(payload));

    try {
      var keyObj = await global.crypto.subtle.importKey(
        "raw", keyBytes,
        { name: "HMAC", hash: "SHA-256" },
        false, ["sign"]
      );
      var sigBuf = await global.crypto.subtle.sign("HMAC", keyObj, _utf8(msg));
      var sig = _bytesToHex(sigBuf);
      var khBuf = await global.crypto.subtle.digest("SHA-256", keyBytes);
      var keyHint = _bytesToHex(khBuf).slice(0, 8);
      return {
        ok: true,
        receipt: Object.assign({
          _schema: payload._schema,
          _signedAt: payload._signedAt,
          producedBy: payload.producedBy,
          studies: payload.studies,
        }, (payload.extra !== undefined ? { extra: payload.extra } : {}), {
          alg: "HMAC-SHA-256",
          keyHint: keyHint,
          signature: sig,
        }),
      };
    } catch (e) {
      return { ok: false, error: "sign failed: " + (e && e.message ? e.message : String(e)) };
    }
  }

  /**
   * Verify a TruthCert receipt against a candidate HMAC key. Returns:
   *   { ok: true,  valid: boolean,  reason?: string }
   *   { ok: false, error: "<reason>" }
   * `valid: true` ⟺ the receipt's signature is a valid HMAC-SHA-256 of
   * the canonical payload under the candidate key (constant-time compare).
   */
  async function verifyTruthCert(receipt, opts) {
    opts = opts || {};
    if (!_hasSubtle()) return { ok: false, error: "WebCrypto SubtleCrypto unavailable" };
    if (!receipt || typeof receipt !== "object") return { ok: false, error: "receipt missing" };
    if (receipt._schema !== SCHEMA) return { ok: false, error: "wrong schema" };
    if (receipt.alg !== "HMAC-SHA-256") return { ok: false, error: "unsupported alg: " + receipt.alg };
    if (typeof receipt.signature !== "string" || receipt.signature.length === 0) {
      return { ok: false, error: "no signature" };
    }

    var keyBytes = null;
    if (typeof opts.key === "string" && opts.key.length) keyBytes = _utf8(opts.key);
    else if (_hasStorage()) {
      try {
        var k = global.localStorage.getItem("truthcert-hmac-key");
        if (k && k.length) keyBytes = _utf8(k);
      } catch (_) { /* ignore */ }
    }
    if (!keyBytes) return { ok: false, error: "no key for verification" };

    var payload = {
      _schema: receipt._schema,
      _signedAt: receipt._signedAt,
      // producedBy is part of the SIGNED payload (added 2026-05-25). Older
      // receipts without it remain verifiable because _canonicalize drops
      // undefined keys, and they were signed without it.
      producedBy: receipt.producedBy,
      studies: receipt.studies,
    };
    // `extra` (e.g. dual-engine concordance) is part of the signed payload when
    // present; same backward-compat rule as producedBy.
    if (receipt.extra !== undefined) payload.extra = receipt.extra;
    var msg = JSON.stringify(_canonicalize(payload));

    try {
      var keyObj = await global.crypto.subtle.importKey(
        "raw", keyBytes,
        { name: "HMAC", hash: "SHA-256" },
        false, ["sign"]
      );
      var sigBuf = await global.crypto.subtle.sign("HMAC", keyObj, _utf8(msg));
      var actual = _bytesToHex(sigBuf);
      // Constant-time hex compare (length-equal). Avoids early-exit
      // timing side channels that a `===` would leak.
      var a = String(receipt.signature);
      if (a.length !== actual.length) return { ok: true, valid: false, reason: "length mismatch" };
      var diff = 0;
      for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ actual.charCodeAt(i);
      return { ok: true, valid: diff === 0, reason: diff === 0 ? undefined : "signature mismatch" };
    } catch (e) {
      return { ok: false, error: "verify failed: " + (e && e.message ? e.message : String(e)) };
    }
  }

  /**
   * Wire a pair of buttons to load/save a textarea against the shared bus.
   * Idempotent if buttons already have listeners (overwrites with new ones).
   *
   *   MaStudies.attachButtons({
   *     btnLoad: "#btn-bus-load",      // CSS selector or HTMLElement
   *     btnSave: "#btn-bus-save",
   *     textarea: "#f-data",            // CSS selector or HTMLElement
   *     format: "label-est-se",         // or "est-se-label" / "est-se-label-mod"
   *     plainLabels: true,              // optional: the page's reader refuses a comma in a name
   *     onAfterLoad: function () {},    // optional callback after load
   *     toast: window.Toast,            // optional Toast object with .show
   *   });
   */
  function attachButtons(opts) {
    if (typeof document === "undefined") return false;
    function el(x) { return typeof x === "string" ? document.querySelector(x) : x; }
    var btnLoad = el(opts.btnLoad);
    var btnSave = el(opts.btnSave);
    var ta = el(opts.textarea);
    if (!ta) return false;
    var fmt = opts.format || "label-est-se";
    var toast = opts.toast || (typeof window !== "undefined" ? window.Toast : null);
    function notify(msg, kind) {
      if (toast && typeof toast.show === "function") toast.show(msg, kind || "warn");
    }
    if (btnLoad) {
      btnLoad.addEventListener("click", function () {
        var studies = read();
        if (!studies.length) { notify("No shared studies yet.", "warn"); return; }
        // The page reads these lines with its own parser (effect, SE, label), so the measure column and CSV quoting of the
        // lossless format stay out of them; a line break in a name becomes a space.
        ta.value = studies.map(function (s) {
          var name = opts.plainLabels ? lineLabel(s.label, true) : String(s.label == null ? "" : s.label).replace(/\s*[\r\n]+\s*/g, " ");
          if (fmt === "est-se-label" || fmt === "est-se-label-mod") return [s.est, s.se, name].concat(fmt === "est-se-label-mod" && s.moderator != null ? [s.moderator] : []).join(", ");
          return textareaFromStudies([Object.assign({}, s, { label: name, measure: null })], fmt);
        }).join("\n");
        ta.dispatchEvent(new Event("input", { bubbles: true }));
        if (typeof opts.onAfterLoad === "function") opts.onAfterLoad(studies);
      });
    }
    if (btnSave) {
      btnSave.addEventListener("click", function () {
        var rows = studiesFromTextarea(ta.value, fmt);
        if (!rows.length) { notify("Nothing to save.", "warn"); return; }
        var ok = write(rows);
        notify(ok ? ("Saved " + rows.length + " studies to shared bus.") : "Could not save to bus.", ok ? "warn" : "error");
      });
    }
    return true;
  }

  // ----- "Verify in R" deep-link -----------------------------------------

  /**
   * Push the supplied (or current) studies to the bus and open webr-validator
   * in a new tab pre-loaded with them. `webrPath` defaults to a relative
   * path that resolves for any app at depth 1 under the repo root
   * (e.g. /forest-plot/ → /webr-validator/). Apps at deeper paths should
   * pass an explicit `webrPath` arg.
   *
   * Omitted studies use the saved bus. Explicit empty or failed current
   * studies refuse navigation instead of falling back to saved data.
   *
   *   MaStudies.openInWebR();                          // open current bus
   *   MaStudies.openInWebR(studies);                   // push these studies + open
   *   MaStudies.openInWebR({ studies, webrPath: ... });
   */
  function openInWebR(arg, opts) {
    opts = (opts && typeof opts === "object") ? opts
         : (arg && typeof arg === "object" && !Array.isArray(arg) ? arg : {});
    var hasStudies = Array.isArray(arg) || Object.prototype.hasOwnProperty.call(opts, "studies");
    var studies = Array.isArray(arg) ? arg : opts.studies;
    if (hasStudies) {
      if (!Array.isArray(studies) || !studies.length) {
        if (typeof global.alert === "function") global.alert("No valid current studies to open in WebR. Check your input first.");
        return false;
      }
      if (!write(studies)) {
        if (typeof global.alert === "function") global.alert("Could not save current studies to the shared bus. WebR was not opened.");
        return false;
      }
    }
    // sanity: if there's nothing on the bus, refuse — opening webr with
    // no studies just shows an empty form, confusing the user.
    if (!read().length) {
      if (typeof global.alert === "function") global.alert("No studies on the shared bus yet — save your data to the bus first.");
      return false;
    }
    var path = opts.webrPath || "../webr-validator/?fromBus=1";
    // Tell the validator which app sent the studies (so it can say whether its
    // inverse-variance re-fit is that app's model) and, when the app passes them,
    // which estimator and test its headline used (so R fits the same model).
    path += validatorQuery(path, opts);
    if (typeof global.open !== "function") return false;
    var w = global.open(path, "_blank", "noopener,noreferrer");
    return !!w;
  }

  function validatorQuery(path, opts) {
    var q = [], from = opts && opts.from;
    if (!from) {
      try {
        var segs = String((global.location && global.location.pathname) || "").split("/").filter(Boolean);
        if (segs.length && /\.html?$/i.test(segs[segs.length - 1])) segs.pop();
        from = segs.length ? segs[segs.length - 1] : "";
      } catch (_) { from = ""; }
    }
    if (from && !/[?&]from=/.test(path)) q.push("from=" + encodeURIComponent(from));
    if (opts && opts.method && !/[?&]method=/.test(path)) q.push("method=" + encodeURIComponent(opts.method));
    if (opts && opts.test && !/[?&]test=/.test(path)) q.push("test=" + encodeURIComponent(opts.test));
    return q.length ? (path.indexOf("?") >= 0 ? "&" : "?") + q.join("&") : "";
  }

  /**
   * Attach a "Verify in R" button to the page. If `btn` resolves, sets up
   * the click handler that calls openInWebR with the optional studies
   * provider (e.g. a function that returns the app's current studies).
   */
  function attachVerifyInRButton(opts) {
    if (typeof document === "undefined" || !opts || !opts.btn) return false;
    var el = typeof opts.btn === "string" ? document.querySelector(opts.btn) : opts.btn;
    if (!el) return false;
    el.addEventListener("click", function () {
      var request = { webrPath: opts.webrPath };
      if (typeof opts.getStudies === "function") {
        try { request.studies = opts.getStudies(); } catch (_) { request.studies = null; }
      }
      // The estimator/test the app's headline uses (value or function), so the
      // validator fits the same model instead of its own PM/z default. These used
      // to be dropped here, so callers could not pass them at all.
      ["method", "test", "from"].forEach(function (k) {
        var v = opts[k];
        if (typeof v === "function") { try { v = v(); } catch (_) { v = null; } }
        if (v) request[k] = String(v);
      });
      openInWebR(request);
    });
    return true;
  }

  // ----- Public API -------------------------------------------------------

  // ----- ?fromBus=1 auto-load ------------------------------------------------
  // "Open in ..." links (Analyse my data, the app-flow catalog) open a page with ?fromBus=1 and expect the shared
  // studies to be there. Pages only loaded them when "Shared" was pressed. Here: once the page has bound its
  // handlers, press that page's own load button, if the bus holds studies. No marker, no bus, or no button: nothing.
  function autoLoadFromBus(win) {
    try {
      var d = win && win.document;
      if (!d || !/[?&]fromBus=1(&|$)/.test(win.location.search || "")) return false;
      var b = d.getElementById("btn-bus-load");
      if (!b || !read().length) return false;
      b.click();
      return true;
    } catch (e) { return false; }
  }
  // Guarded: page-test harnesses run the page scripts in a bare vm (no setTimeout, stubbed document).
  if (typeof window !== "undefined" && window.document && window.location && typeof setTimeout === "function") {
    var kick = function () { setTimeout(function () { autoLoadFromBus(window); }, 0); };
    try {
      if (window.document.readyState === "loading") window.document.addEventListener("DOMContentLoaded", kick); else kick();
    } catch (e) { /* stubbed document: nothing to auto-load */ }
  }

  var api = {
    autoLoadFromBus: autoLoadFromBus,
    KEY: KEY,
    SCHEMA: SCHEMA,
    Z975: Z975,
    read: read,
    write: write,
    merge: merge,
    clear: clear,
    validate: validate,
    normalizeStudy: normalizeStudy,
    buildEnvelope: buildEnvelope,
    dropPoisoned: dropPoisoned,
    fromCI: fromCI,
    zForLevel: zForLevel,
    toRatio: toRatio,
    measureConsistency: measureConsistency,
    parseCSV: parseCSV,
    toCSV: toCSV,
    studiesFromTextarea: studiesFromTextarea,
    textareaFromStudies: textareaFromStudies,
    lineLabel: lineLabel,
    attachButtons: attachButtons,
    toTruthCert: toTruthCert,
    verifyTruthCert: verifyTruthCert,
    openInWebR: openInWebR,
    attachVerifyInRButton: attachVerifyInRButton,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  global.MaStudies = api;
})(typeof window !== "undefined" ? window : globalThis);
