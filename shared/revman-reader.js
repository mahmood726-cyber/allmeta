/* shared/revman-reader.js — Cochrane RevMan .rm5 / .rm6 → ma-comparisons-v1.
 *
 * RevMan stores reviews as XML (sometimes wrapped in a zip envelope). This
 * module reads either form, walks the documented schema, and emits a
 * normalised object the importer UI renders + pushes to the cross-tool bus.
 *
 * Documented schema highlights (per Cochrane KB):
 *   <COCHRANE_REVIEW>
 *     <COVER_SHEET>
 *       <TITLE>…</TITLE>
 *       <VERSION>…</VERSION>
 *     </COVER_SHEET>
 *     <ANALYSES_AND_DATA>
 *       <COMPARISON NAME="…">
 *         <DICH_OUTCOME NAME="…" EFFECT_MEASURE="OR|RR|RD|PETO_OR">
 *           <DICH_SUBGROUP NAME="…">
 *             <DICH_DATA STUDY_ID="X" EVENTS_1 TOTAL_1 EVENTS_2 TOTAL_2 />
 *           </DICH_SUBGROUP>
 *         </DICH_OUTCOME>
 *         <CONTINUOUS_OUTCOME NAME="…" EFFECT_MEASURE="MD|SMD">
 *           <CONTINUOUS_DATA STUDY_ID N_1 MEAN_1 SD_1 N_2 MEAN_2 SD_2 />
 *         </CONTINUOUS_OUTCOME>
 *         <O_E_AND_VARIANCE_OUTCOME EFFECT_MEASURE="HR|OR">
 *           <O_E_AND_VARIANCE_DATA STUDY_ID O_MINUS_E VARIANCE />
 *         </O_E_AND_VARIANCE_OUTCOME>
 *       </COMPARISON>
 *     </ANALYSES_AND_DATA>
 *     <STUDIES_AND_REFERENCES>
 *       <STUDIES>
 *         <STUDY ID="X" NAME="…" YEAR_OF_PUB="…" />
 *       </STUDIES>
 *     </STUDIES_AND_REFERENCES>
 *   </COCHRANE_REVIEW>
 *
 * Returns from parse(buffer):
 *   {
 *     title, version, studyCount, notReadRows (data rows with a missing or impossible count, left out),
 *     studies: { [id]: { id, name, year } },
 *     comparisons: [ {
 *       id, name,
 *       outcomes: [ {
 *         name, type: "binary" | "continuous" | "o_e_var",
 *         effectMeasure: "OR" | "RR" | "RD" | "PETO_OR" | "MD" | "SMD" | "HR",
 *         arm1Name, arm2Name,
 *         studies: [ { id, name, year, scale, arms: [{treatment, events, n} | {treatment, mean, sd, n}] } ]
 *       } ]
 *     } ]
 *   }
 *
 * comparisonToBus(comparison) flattens the first compatible outcome into a
 * ma-comparisons-v1 envelope. Mixed-scale outcomes are split into separate
 * comparisons in the dropdown — never silently combined.
 */
(function (global) {
  "use strict";

  // ----- File-shape detection (zip vs raw XML) ----------------------------

  function _isZip(buf) {
    if (!buf || buf.byteLength < 4) return false;
    var view = new Uint8Array(buf, 0, 4);
    // ZIP local file header magic = "PK\003\004"
    return view[0] === 0x50 && view[1] === 0x4B && view[2] === 0x03 && view[3] === 0x04;
  }

  function _decodeXml(buf) {
    // Decode with the encoding the prolog declares (RevMan 5.0 wrote ISO-8859-1); UTF-8 otherwise.
    var bytes = new Uint8Array(buf);
    var head = String.fromCharCode.apply(null, bytes.subarray(0, 200));
    var m = /^\s*<\?xml[^>]*encoding\s*=\s*["']([A-Za-z0-9._-]+)["']/.exec(head);
    try { return new TextDecoder(m ? m[1] : "utf-8").decode(bytes); }
    catch (e) { return new TextDecoder("utf-8").decode(bytes); }
  }

  // ----- Parser -----------------------------------------------------------

  function _attr(el, name) {
    if (!el || !el.getAttribute) return null;
    var v = el.getAttribute(name);
    return (v == null || v === "") ? null : v;
  }
  function _numAttr(el, name) {
    var v = _attr(el, name);
    if (v == null) return null;
    // The whole text must be a number: parseFloat reads "1,200" as 1. Such a row counts as not read.
    var n = v.trim() === "" ? NaN : Number(v);
    return Number.isFinite(n) ? n : null;
  }
  // "1999a" is still 1999.
  function _yearAttr(el, name) {
    var n = parseFloat(_attr(el, name));
    return Number.isFinite(n) ? n : null;
  }
  // RevMan 5 writes NAME, GROUP_LABEL_1 and GROUP_LABEL_2 as child elements of a comparison or outcome
  // (<NAME>Death</NAME>), not as attributes. Only DIRECT children count: a comparison's subtree also holds the
  // names of its outcomes and subgroups.
  function _childText(el, tag) {
    var kids = (el && el.childNodes) || [];
    for (var i = 0; i < kids.length; i++) {
      if (kids[i].nodeType === 1 && kids[i].nodeName === tag) {
        var t = (kids[i].textContent || "").trim();
        return t || null;
      }
    }
    return null;
  }
  function _label(el, tag) { return _attr(el, tag) || _childText(el, tag); }
  // The subgroup (DICH_SUBGROUP, CONT_SUBGROUP, ...) a data row sits in, if any.
  function _subgroupOf(d, outcomeNode) {
    for (var p = d.parentNode; p && p !== outcomeNode; p = p.parentNode) {
      if (p.nodeType === 1 && /_SUBGROUP$/.test(p.nodeName)) return _label(p, "NAME") || ("subgroup " + (_attr(p, "NO") || "?"));
    }
    return null;
  }
  // Preserve element identity separately from its display name. Position also
  // distinguishes missing or repeated NO attributes without changing study labels.
  function _subgroupId(d, outcomeNode) {
    var groups = [].slice.call(outcomeNode.getElementsByTagName("*")).filter(function (el) { return /_SUBGROUP$/.test(el.nodeName); });
    for (var p = d.parentNode; p && p !== outcomeNode; p = p.parentNode) {
      if (p.nodeType === 1 && /_SUBGROUP$/.test(p.nodeName)) {
        return (_attr(p, "NO") ? "NO " + _attr(p, "NO") + ", " : "") + "position " + (groups.indexOf(p) + 1);
      }
    }
    return null;
  }
  // A study can sit in more than one subgroup of one outcome (men and women, two doses). Under one id the bus (which
  // keys studies by id) would read the rows as one study, so rows of a study that appears more than once are named
  // "id (subgroup)". Those rows are independent only if their arms are different people (men vs women). Two doses
  // against ONE control group reuse that arm: the rows are correlated, and pooling them as independent counts the
  // control patients twice. Such rows (same study, an arm with identical data) are listed in outcome.sharedArms so
  // the importer can flag them by name. They are not modelled (no covariance, no split of the shared arm).
  function _armKey(a) { return [a.events, a.mean, a.sd, a.n].join("|"); }
  function _uniqueStudyIds(outcome) {
    var count = Object.create(null);
    outcome.studies.forEach(function (s) { count[s.id] = (count[s.id] || 0) + 1; });
    var shared = [];
    Object.keys(count).forEach(function (id) {
      if (count[id] < 2) return;
      var rows = outcome.studies.filter(function (s) { return s.id === id && s.arms && s.arms.length === 2; });
      for (var k = 1; k >= 0; k--) {          // the control arm (arm 2) first
        var seen = Object.create(null), hit = false;
        rows.forEach(function (s) { var key = _armKey(s.arms[k]); if (seen[key]) hit = true; seen[key] = 1; });
        if (hit) { shared.push({ study: rows[0].name, arm: rows[0].arms[k].treatment }); break; }
      }
    });
    outcome.sharedArms = shared;
    var used = Object.create(null);
    outcome.studies.forEach(function (s, i) {
      if (count[s.id] > 1) {
        var tag = s.subgroup || ("row " + (i + 1));
        if (used[s.id + "|" + tag]) tag += ", row " + (i + 1);
        used[s.id + "|" + tag] = 1;
        s.id = s.id + " (" + tag + ")";
        s.name = s.name + " (" + tag + ")";
      }
    });
    return outcome;
  }
  function _textOf(parent, tag) {
    if (!parent) return null;
    var el = parent.getElementsByTagName(tag)[0];
    return el ? (el.textContent || "").trim() : null;
  }

  function _collectStudies(doc) {
    // STUDY entries live under STUDIES_AND_REFERENCES > STUDIES. Index by ID
    // so DICH_DATA / CONTINUOUS_DATA can resolve the human-readable name.
    var out = Object.create(null);
    var nodes = doc.getElementsByTagName("STUDY");
    for (var i = 0; i < nodes.length; i++) {
      var s = nodes[i];
      var id = _attr(s, "ID");
      if (!id) continue;
      out[id] = {
        id: id,
        name: _attr(s, "NAME") || id,
        year: _yearAttr(s, "YEAR") != null ? _yearAttr(s, "YEAR") : _yearAttr(s, "YEAR_OF_PUB"),
      };
    }
    return out;
  }

  function _readDichOutcome(node, studyIndex, group1, group2) {
    var effect = _attr(node, "EFFECT_MEASURE") || "OR";
    // PETO_OR collapses to OR for downstream purposes.
    var em = effect === "PETO_OR" ? "OR" : effect.toUpperCase();
    var t1 = _label(node, "GROUP_LABEL_1") || group1 || "Group 1";
    var t2 = _label(node, "GROUP_LABEL_2") || group2 || "Group 2";

    var swap = /^(YES|TRUE)$/i.test(_attr(node, "SWAP_EVENTS") || "");
    var studies = [], skipped = 0;
    var dataNodes = node.getElementsByTagName("DICH_DATA");
    for (var i = 0; i < dataNodes.length; i++) {
      var d = dataNodes[i];
      var sid = _attr(d, "STUDY_ID");
      var e1 = _numAttr(d, "EVENTS_1"), n1 = _numAttr(d, "TOTAL_1");
      var e2 = _numAttr(d, "EVENTS_2"), n2 = _numAttr(d, "TOTAL_2");
      if (e1 == null || n1 == null || e2 == null || n2 == null) { skipped++; continue; }
      // SWAP_EVENTS="YES": RevMan analyses the non-events (n - events) of both arms, as meta::metacr does.
      if (swap) { e1 = n1 - e1; e2 = n2 - e2; }
      var meta = studyIndex[sid] || { id: sid, name: sid, year: null };
      studies.push({
        id: meta.id, name: meta.name, year: meta.year, subgroup: _subgroupOf(d, node), subgroupId: _subgroupId(d, node),
        scale: em,
        arms: [
          { treatment: t1, events: e1, n: n1 },
          { treatment: t2, events: e2, n: n2 },
        ],
      });
    }
    return {
      name: (_label(node, "NAME") || "Outcome") + (swap ? " (non-events: RevMan swaps events for this outcome)" : ""),
      type: "binary", swapEvents: swap,
      effectMeasure: em,
      arm1Name: t1, arm2Name: t2,
      studies: studies, notReadRows: skipped,
    };
  }

  // RevMan 5 writes CONT_OUTCOME / CONT_DATA with the arm sizes in TOTAL_1 / TOTAL_2 (meta::read.rm5);
  // CONTINUOUS_OUTCOME / CONTINUOUS_DATA with N_1 / N_2 are still read.
  function _readContinuousOutcome(node, studyIndex, group1, group2) {
    var em = (_attr(node, "EFFECT_MEASURE") || "MD").toUpperCase();
    var t1 = _label(node, "GROUP_LABEL_1") || group1 || "Group 1";
    var t2 = _label(node, "GROUP_LABEL_2") || group2 || "Group 2";

    var studies = [], skipped = 0;
    var dataNodes = [].slice.call(node.getElementsByTagName("CONT_DATA")).concat([].slice.call(node.getElementsByTagName("CONTINUOUS_DATA")));
    for (var i = 0; i < dataNodes.length; i++) {
      var d = dataNodes[i];
      var sid = _attr(d, "STUDY_ID");
      var n1 = _numAttr(d, "TOTAL_1") != null ? _numAttr(d, "TOTAL_1") : _numAttr(d, "N_1"),  m1 = _numAttr(d, "MEAN_1"), sd1 = _numAttr(d, "SD_1");
      var n2 = _numAttr(d, "TOTAL_2") != null ? _numAttr(d, "TOTAL_2") : _numAttr(d, "N_2"),  m2 = _numAttr(d, "MEAN_2"), sd2 = _numAttr(d, "SD_2");
      if (m1 == null || sd1 == null || n1 == null || m2 == null || sd2 == null || n2 == null) { skipped++; continue; }
      if (sd1 <= 0 || sd2 <= 0 || n1 <= 0 || n2 <= 0) { skipped++; continue; }
      var meta = studyIndex[sid] || { id: sid, name: sid, year: null };
      studies.push({
        id: meta.id, name: meta.name, year: meta.year, subgroup: _subgroupOf(d, node), subgroupId: _subgroupId(d, node),
        scale: em,
        arms: [
          { treatment: t1, mean: m1, sd: sd1, n: n1 },
          { treatment: t2, mean: m2, sd: sd2, n: n2 },
        ],
      });
    }
    return {
      name: _label(node, "NAME") || "Outcome",
      type: "continuous",
      effectMeasure: em,
      arm1Name: t1, arm2Name: t2,
      studies: studies, notReadRows: skipped,
    };
  }

  function _readOEVarianceOutcome(node, studyIndex, group1, group2) {
    // O-E/Var outcomes carry a per-study log-HR (or log-OR for Peto) and its
    // variance directly. The bus doesn't carry pre-computed effects natively
    // (it carries arm-level counts), so we surface this as a "summary"
    // outcome whose arms carry a synthetic effect column. NMA consumers that
    // can ingest yi/vi (forest-plot path) will pick it up via the bus reader.
    var em = (_attr(node, "EFFECT_MEASURE") || "HR").toUpperCase();
    var t1 = _label(node, "GROUP_LABEL_1") || group1 || "Experimental";
    var t2 = _label(node, "GROUP_LABEL_2") || group2 || "Control";

    var studies = [], skipped = 0;
    // RevMan 5: IPD_DATA with O_E and VAR (meta::read.rm5); O_E_AND_VARIANCE_DATA with O_MINUS_E / VARIANCE still read.
    var dataNodes = [].slice.call(node.getElementsByTagName("IPD_DATA")).concat([].slice.call(node.getElementsByTagName("O_E_AND_VARIANCE_DATA")));
    for (var i = 0; i < dataNodes.length; i++) {
      var d = dataNodes[i];
      var sid = _attr(d, "STUDY_ID");
      var oe = _numAttr(d, "O_E") != null ? _numAttr(d, "O_E") : _numAttr(d, "O_MINUS_E");
      var va = _numAttr(d, "VAR") != null ? _numAttr(d, "VAR") : _numAttr(d, "VARIANCE");
      if (oe == null || va == null || va <= 0) { skipped++; continue; }
      var meta = studyIndex[sid] || { id: sid, name: sid, year: null };
      // Peto/O-E log estimate is oe/va; SE is 1/sqrt(va).
      var yi = oe / va, se = 1 / Math.sqrt(va);
      studies.push({
        id: meta.id, name: meta.name, year: meta.year, subgroup: _subgroupOf(d, node), subgroupId: _subgroupId(d, node),
        scale: em,
        precomputed: { est: yi, se: se },
        arms: [
          { treatment: t1, oeVarianceEst: yi, se: se },
          { treatment: t2, isReference: true },
        ],
      });
    }
    return {
      name: _label(node, "NAME") || "Outcome",
      type: "o_e_var",
      effectMeasure: em,
      arm1Name: t1, arm2Name: t2,
      studies: studies, notReadRows: skipped,
    };
  }

  // Generic inverse-variance outcomes (IV_OUTCOME / IV_DATA: EFFECT_SIZE, SE, as RevMan writes them and meta::read.rm5
  // reads them) carry a study effect, not arm data.
  // The arm-level bus cannot hold them, but they are listed so that the importer can say so.
  function _readIVOutcome(node, studyIndex, group1, group2) {
    var studies = [], skipped = 0;
    var dataNodes = node.getElementsByTagName("IV_DATA");
    for (var i = 0; i < dataNodes.length; i++) {
      var d = dataNodes[i], sid = _attr(d, "STUDY_ID");
      var est = _numAttr(d, "EFFECT_SIZE"), se = _numAttr(d, "SE");
      if (est == null) est = _numAttr(d, "ESTIMATE");
      if (est == null || se == null || !(se > 0)) { skipped++; continue; }
      var meta = studyIndex[sid] || { id: sid, name: sid, year: null };
      studies.push({ id: meta.id, name: meta.name, year: meta.year, subgroup: _subgroupOf(d, node), subgroupId: _subgroupId(d, node), scale: (_attr(node, "EFFECT_MEASURE") || "").toUpperCase(),
        precomputed: { est: est, se: se }, arms: [] });
    }
    return {
      name: _label(node, "NAME") || "Outcome", type: "iv",
      effectMeasure: (_attr(node, "EFFECT_MEASURE") || "").toUpperCase(),
      arm1Name: _label(node, "GROUP_LABEL_1") || group1 || "Group 1",
      arm2Name: _label(node, "GROUP_LABEL_2") || group2 || "Group 2",
      studies: studies, notReadRows: skipped,
    };
  }

  function _readComparison(node, studyIndex) {
    var name = _label(node, "NAME") || "Comparison";
    var g1 = _label(node, "GROUP_LABEL_1"), g2 = _label(node, "GROUP_LABEL_2");
    var outcomes = [];

    var dichNodes = node.getElementsByTagName("DICH_OUTCOME");
    for (var i = 0; i < dichNodes.length; i++) outcomes.push(_uniqueStudyIds(_readDichOutcome(dichNodes[i], studyIndex, g1, g2)));
    ["CONT_OUTCOME", "CONTINUOUS_OUTCOME"].forEach(function (tag) {
      var contNodes = node.getElementsByTagName(tag);
      for (var j = 0; j < contNodes.length; j++) outcomes.push(_uniqueStudyIds(_readContinuousOutcome(contNodes[j], studyIndex, g1, g2)));
    });
    ["IPD_OUTCOME", "O_E_AND_VARIANCE_OUTCOME"].forEach(function (tag) {
      var oeNodes = node.getElementsByTagName(tag);
      for (var k = 0; k < oeNodes.length; k++) outcomes.push(_uniqueStudyIds(_readOEVarianceOutcome(oeNodes[k], studyIndex, g1, g2)));
    });
    var ivNodes = node.getElementsByTagName("IV_OUTCOME");
    for (var v = 0; v < ivNodes.length; v++) outcomes.push(_uniqueStudyIds(_readIVOutcome(ivNodes[v], studyIndex, g1, g2)));

    return {
      id: _attr(node, "ID") || ("comp_" + Math.random().toString(36).slice(2, 8)),
      name: name, outcomes: outcomes,
    };
  }

  function _parseXmlString(xmlStr) {
    var doc = new DOMParser().parseFromString(xmlStr, "application/xml");
    var parseErr = doc.getElementsByTagName("parsererror")[0];
    if (parseErr) throw new Error("Malformed XML: " + (parseErr.textContent || "").slice(0, 200));

    var root = doc.getElementsByTagName("COCHRANE_REVIEW")[0];
    if (!root) throw new Error("Not a RevMan file (no <COCHRANE_REVIEW> root)");

    var title = _textOf(doc, "TITLE");
    var version = _attr(root, "VERSION") || _attr(root, "REVMAN_SUB_VERSION") || _attr(root, "REVMAN_VERSION") || _textOf(doc, "VERSION") || _textOf(doc, "REVMAN_VERSION");

    var studyIndex = _collectStudies(doc);
    var compNodes = doc.getElementsByTagName("COMPARISON");
    var comparisons = [];
    for (var i = 0; i < compNodes.length; i++) comparisons.push(_readComparison(compNodes[i], studyIndex));

    var studyCount = comparisons.reduce(function (n, c) {
      return n + c.outcomes.reduce(function (m, o) { return m + o.studies.length; }, 0);
    }, 0);

    var notReadRows = comparisons.reduce(function (n, c) {
      return n + c.outcomes.reduce(function (m, o) { return m + (o.notReadRows || 0); }, 0);
    }, 0);
    var unrecognisedNodes = _unrecognisedAnalysisNodes(doc);
    notReadRows += unrecognisedNodes.filter(function (n) { return n.kind === "data"; }).length;
    return { title: title, version: version, studies: studyIndex, comparisons: comparisons, studyCount: studyCount, notReadRows: notReadRows, unrecognisedNodes: unrecognisedNodes };
  }

  // Account for analysis-shaped elements which none of the readers above visit.
  // Outcome containers are warnings, not extra rows; only data nodes add rows.
  function _unrecognisedAnalysisNodes(doc) {
    var dataTags = {
      DICH_OUTCOME: ["DICH_DATA"],
      CONT_OUTCOME: ["CONT_DATA", "CONTINUOUS_DATA"],
      CONTINUOUS_OUTCOME: ["CONT_DATA", "CONTINUOUS_DATA"],
      IPD_OUTCOME: ["IPD_DATA", "O_E_AND_VARIANCE_DATA"],
      O_E_AND_VARIANCE_OUTCOME: ["IPD_DATA", "O_E_AND_VARIANCE_DATA"],
      IV_OUTCOME: ["IV_DATA"]
    };
    return [].slice.call(doc.getElementsByTagName("*")).reduce(function (unread, node) {
      var tag = node.nodeName, kind = /_OUTCOME$/.test(tag) ? "outcome" : /_DATA$/.test(tag) ? "data" : null;
      if (!kind || tag === "ANALYSES_AND_DATA") return unread;
      var comparison = false, analysis = false, readData = false, outcomeName = null;
      for (var p = node.parentNode; p; p = p.parentNode) {
        if (p.nodeName === "COMPARISON") comparison = true;
        if (p.nodeName === "ANALYSES_AND_DATA") analysis = true;
        if (!outcomeName && /_OUTCOME$/.test(p.nodeName)) outcomeName = _label(p, "NAME") || p.nodeName;
        if (dataTags[p.nodeName] && dataTags[p.nodeName].indexOf(tag) >= 0) readData = true;
      }
      if ((!comparison && !analysis) || (comparison && (kind === "outcome" ? dataTags[tag] : readData))) return unread;
      unread.push({ kind: kind, tag: tag, name: kind === "outcome" ? _label(node, "NAME") : _attr(node, "STUDY_ID"), outcome: outcomeName });
      return unread;
    }, []);
  }

  // ----- Public entry point ----------------------------------------------

  /**
   * Parse a .rm5 / .rm6 ArrayBuffer. Auto-detects zip vs raw XML. Returns a
   * Promise. Pass `opts.jszip` to inject the JSZip global (the importer page
   * loads JSZip up-front so this stays a thin wrapper).
   */
  function parse(buffer, opts) {
    opts = opts || {};
    return new Promise(function (resolve, reject) {
      try {
        if (_isZip(buffer)) {
          var JSZip = opts.jszip || global.JSZip;
          if (!JSZip) {
            reject(new Error("File is zipped but JSZip is not loaded."));
            return;
          }
          JSZip.loadAsync(buffer).then(function (zip) {
            // RevMan zip typically contains a single .rm5 entry + supplementary files.
            var entries = Object.keys(zip.files).filter(function (n) {
              return !zip.files[n].dir && /\.(rm5|rm6|xml)$/i.test(n);
            });
            if (!entries.length) {
              entries = Object.keys(zip.files).filter(function (n) { return !zip.files[n].dir; });
            }
            if (!entries.length) { reject(new Error("Zip is empty.")); return; }
            // Prefer files whose name starts with "review" or matches "*.rm*"
            entries.sort(function (a, b) {
              var sa = /review|\.rm/i.test(a) ? 0 : 1;
              var sb = /review|\.rm/i.test(b) ? 0 : 1;
              return sa - sb;
            });
            zip.file(entries[0]).async("arraybuffer").then(function (xmlBuf) {
              try { resolve(_parseXmlString(_decodeXml(xmlBuf))); }
              catch (e) { reject(e); }
            }, reject);
          }, function (zerr) { reject(new Error("Zip parse failed: " + (zerr.message || zerr))); });
        } else {
          resolve(_parseXmlString(_decodeXml(buffer)));
        }
      } catch (e) { reject(e); }
    });
  }

  /**
   * Pick the first non-empty outcome from a comparison and emit an
   * ma-comparisons-v1 envelope. Multi-outcome comparisons are NOT silently
   * merged — the importer UI presents them as separate dropdown entries so
   * the user picks one outcome at a time.
   *
   * Returns a fully-validated envelope ready for MaComparisons.write().
   */
  function comparisonToBus(comparison, opts) {
    if (!comparison || !Array.isArray(comparison.outcomes)) return null;
    // Prefer a non-empty outcome the bus can represent as arm-level counts
    // (DICH / CONTINUOUS). O-E/Variance outcomes are summary log-HR / Peto effects,
    // NOT 2x2 counts: the bus carries arm counts and ma-comparisons normalizeStudy
    // strips any precomputed sidecar, so emitting placeholder 0/1 arms for them
    // would silently feed a downstream meta-analysis garbage (0/1-vs-0/1). So skip
    // O-E outcomes here and, if that's all the comparison has, signal "unsupported"
    // so the caller can refuse the push with a clear message instead of corrupting.
    // The bus carries ONE effect measure per envelope, so a comparison with a binary
    // and a continuous outcome cannot go in together. opts.outcomeIndex picks the
    // outcome explicitly; without it the first pushable one is sent, and the others
    // are listed in env._otherOutcomes so the caller can say they were not sent.
    var firstOutcome = null, oeOnly = null, firstIdx = -1;
    var wanted = opts && Number.isInteger(opts.outcomeIndex) ? opts.outcomeIndex : null;
    if (wanted != null) {
      var w = comparison.outcomes[wanted];
      if (!w || !w.studies || w.studies.length === 0) return null;
      if (w.type === "o_e_var" || w.type === "iv") return { _unsupported: w.type, name: w.name, effectMeasure: w.effectMeasure };
      firstOutcome = w; firstIdx = wanted;
    } else {
      for (var i = 0; i < comparison.outcomes.length; i++) {
        var o = comparison.outcomes[i];
        if (!o.studies || o.studies.length === 0) continue;
        if (o.type === "o_e_var" || o.type === "iv") { if (!oeOnly) oeOnly = o; continue; }
        firstOutcome = o; firstIdx = i; break;
      }
    }
    if (!firstOutcome) {
      if (oeOnly) return { _unsupported: oeOnly.type, name: oeOnly.name, effectMeasure: oeOnly.effectMeasure };
      return null;
    }
    var otherOutcomes = [];
    for (var q = 0; q < comparison.outcomes.length; q++) {
      var oq = comparison.outcomes[q];
      if (q === firstIdx || !oq.studies || oq.studies.length === 0 || oq.type === "o_e_var" || oq.type === "iv") continue;
      otherOutcomes.push({ index: q, name: oq.name, type: oq.type, effectMeasure: oq.effectMeasure, studies: oq.studies.length });
    }

    // Binary or continuous: arm rows carry events/n or mean/sd directly.
    var studies = firstOutcome.studies.map(function (s) {
      return {
        id: s.id, year: s.year, arms: s.arms,
      };
    });
    if (!global.MaComparisons) {
      return {
        _schema: "ma-comparisons-v1",
        _savedAt: new Date().toISOString(),
        effectMeasure: firstOutcome.effectMeasure,
        studies: studies,
        _otherOutcomes: otherOutcomes,
      };
    }
    // buildEnvelope drops studies whose rows are incomplete or impossible
    // (missing counts, events>n, sd<=0). Report how many so the importer can
    // tell the user instead of silently shipping fewer studies than they saw.
    var env = global.MaComparisons.buildEnvelope(studies, firstOutcome.effectMeasure);
    var dropped = studies.length - (env.studies ? env.studies.length : 0);
    if (dropped > 0) env._dropped = dropped;
    env._otherOutcomes = otherOutcomes;
    if (firstOutcome.sharedArms && firstOutcome.sharedArms.length) env._sharedArms = firstOutcome.sharedArms;
    return env;
  }

  var api = { parse: parse, comparisonToBus: comparisonToBus,
              _parseXmlString: _parseXmlString, _isZip: _isZip };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.RevmanReader = api;
})(typeof window !== "undefined" ? window : globalThis);
