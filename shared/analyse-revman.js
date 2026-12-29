/* RevManReader output to the existing Analyse table input. No effect-size calculations. */
(function (global) {
  "use strict";
  function reason(o) {
    return o.type === "iv" ? "generic inverse-variance: effects and SEs, not arm data" :
      o.type === "o_e_var" ? "O-E and variance: summary effects, not arm data" :
      ["binary", "continuous"].indexOf(o.type) < 0 ? "unsupported outcome type" : "";
  }
  function groupId(s) { return s.subgroupId == null ? (s.subgroup || null) : s.subgroupId; }
  function choices(review) {
    var result = [];
    review.comparisons.forEach(function (c, ci) {
      c.outcomes.forEach(function (o, oi) {
        var groups = [];
        o.studies.forEach(function (s) {
          var id = groupId(s);
          if (!groups.some(function (g) { return g.id === id; })) groups.push({ id: id, name: s.subgroup || null });
        });
        if (!groups.length || reason(o)) groups = [{ id: null, name: null }];
        groups.forEach(function (g) {
          var duplicate = groups.filter(function (other) { return other.name === g.name; }).length > 1;
          var label = (g.name || "ungrouped rows") + (duplicate ? " [" + g.id + "]" : "");
          result.push({ comparison: ci, outcome: oi, subgroup: g.id, subgroupLabel: label,
            label: c.name + " / " + o.name + " / " + label + (reason(o) ? " (not carried over)" : "") });
        });
      });
    });
    return result;
  }
  function clean(x) { return String(x == null ? "" : x).replace(/[\r\n\t]+/g, " "); }
  function cell(x) { return '"' + clean(x).replace(/"/g, '""') + '"'; }
  function table(review, choice) {
    var c = review.comparisons[choice.comparison], o = c.outcomes[choice.outcome];
    var notes = [], rows = [], total = 0, invalid = 0, otherGroup = 0;
    review.comparisons.forEach(function (co, ci) {
      co.outcomes.forEach(function (out, oi) {
        var n = out.studies.length + (out.notReadRows || 0); total += n;
        if (ci !== choice.comparison || oi !== choice.outcome) {
          notes.push("Not carried over: " + clean(co.name) + " / " + clean(out.name) + ": " + n + " rows (" + (reason(out) || "another outcome; not selected") + ").");
        }
      });
    });
    ["outcome", "data"].forEach(function (kind) {
      var unread = (review.unrecognisedNodes || []).filter(function (n) { return n.kind === kind; });
      if (kind === "data") total += unread.length;
      if (unread.length) notes.push("Not carried over: " + unread.length + " unrecognised " + kind + " node(s): " + unread.map(function (n) {
        return (n.file ? clean(n.file) + " / " : "") + clean(n.tag) + (n.name ? " (" + (kind === "data" ? "study " : "") + clean(n.name) + ")" : "") + (n.outcome ? " in " + clean(n.outcome) : "");
      }).join(", ") + ".");
    });
    if (reason(o)) notes.push("Not carried over: " + reason(o) + ".");
    else o.studies.forEach(function (s) {
      if (groupId(s) !== choice.subgroup) { otherGroup++; return; }
      var a = s.arms[0], b = s.arms[1];
      var valid = a && b && [a, b].every(function (arm) {
        return Number.isInteger(arm.n) && arm.n > 0 && (o.type === "binary" ?
          Number.isInteger(arm.events) && arm.events >= 0 && arm.events <= arm.n :
          Number.isFinite(arm.mean) && Number.isFinite(arm.sd) && arm.sd > 0);
      });
      if (!valid) { invalid++; return; }
      // RevMan study names usually end in the year already ("Smith 2001", "Smith 2001a").
      var label = clean(s.name || s.id);
      if (s.year != null && !new RegExp("(^|\\D)" + s.year + "[a-z]?(\\D|$)", "i").test(label)) label += " " + s.year;
      rows.push([label].concat(o.type === "binary" ? [a.events, a.n, b.events, b.n] : [a.mean, a.sd, a.n, b.mean, b.sd, b.n]));
    });
    notes.unshift(rows.length + " rows read; " + (total - rows.length) + " rows left out across the " + (review.archive ? "archive" : "file") + ".");
    if (review.skippedFiles && review.skippedFiles.length) notes.push("Not carried over: " + review.skippedFiles.length + " non-review XML files: " + review.skippedFiles.map(clean).join(", ") + ". Row counts cover RevMan review documents only.");
    if (review.unreadableFiles && review.unreadableFiles.length) notes.push("Not carried over: " + review.unreadableFiles.length + " file(s) in this ZIP could not be read: " + review.unreadableFiles.map(clean).join(", ") + ". Their rows are not in the counts above.");
    notes.push("RevMan arm order retained: treatment = " + clean(o.arm1Name) + "; control = " + clean(o.arm2Name) + ".");
    notes.push("Subgroups are not merged. Selected: " + clean(choice.subgroupLabel || choice.subgroup || "ungrouped rows") + "; " + otherGroup + " readable rows in other subgroups left out.");
    notes.push((o.notReadRows || 0) + " rows in this outcome not read by the RevMan reader (missing or invalid counts, means or SDs); their subgroup is not available.");
    if (invalid) notes.push(invalid + " additional rows left out: impossible arm counts or non-positive SDs.");
    if (o.sharedArms && o.sharedArms.length) notes.push("Shared arms flagged in this outcome: " + o.sharedArms.map(function (s) { return clean(s.study) + " / " + clean(s.arm); }).join(", ") + ". Rows may not be independent; shared-arm covariance is not modelled.");
    notes.push("RevMan model settings, weights and pooled results are not imported. Review the analysis plan.");
    var header = o.type === "binary" ? "study,events_treatment,n_treatment,events_control,n_control" : "study,mean_treatment,sd_treatment,n_treatment,mean_control,sd_control,n_control";
    var text = rows.length ? notes.map(function (n) { return "# " + n; }).join("\n") + "\n" + header + "\n" + rows.map(function (r) { return r.map(cell).join(","); }).join("\n") : "";
    return { text: text, notes: notes, read: rows.length, left: total - rows.length, measure: o.effectMeasure, name: choice.label };
  }
  async function parse(bytes) {
    var buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    if (!global.RevmanReader._isZip(buffer)) return global.RevmanReader.parse(buffer);
    var zip = await global.JSZip.loadAsync(bytes);
    var entries = Object.keys(zip.files).filter(function (name) {
      // A ZIP made on a Mac holds "__MACOSX/._name" beside each file; those are not XML.
      return !zip.files[name].dir && !/(^|\/)(__MACOSX\/|\._)/.test(name) && /\.(rm5|rm6|revman|xml)$/i.test(name);
    });
    entries.sort(function (a, b) {
      function rank(name) { return /\.(rm5|rm6|revman)$/i.test(name) ? 0 : /(^|\/)review[^/]*\.xml$/i.test(name) ? 1 : 2; }
      return rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0);
    });
    if (!entries.length) throw new Error("No RevMan XML file was found in this ZIP.");
    // JSZip exposes the central-directory size on loaded entries. Check it
    // before allocating any XML, then enforce the same cap on actual total bytes.
    var maxXmlBytes = 40 * 1e6;
    var refusal = "The XML inside this ZIP is larger than 40 MB; paste the study rows instead.";
    var declaredTotal = 0;
    entries.forEach(function (name) {
      var data = zip.files[name]._data, declared = data && data.uncompressedSize;
      if (declared != null && (!Number.isSafeInteger(declared) || declared < 0)) throw new Error("The ZIP has an invalid XML size; paste the study rows instead.");
      declaredTotal += declared || 0;
      if (declaredTotal > maxXmlBytes) throw new Error(refusal);
    });
    var combined = { title: "ZIP archive", comparisons: [], archive: true, skippedFiles: [], unreadableFiles: [], unrecognisedNodes: [] };
    var actualTotal = 0, reviews = 0, firstError = null;
    for (var i = 0; i < entries.length; i++) {
      var name = entries[i], xml = await zip.files[name].async("arraybuffer");
      actualTotal += xml.byteLength;
      if (actualTotal > maxXmlBytes) throw new Error(refusal);
      var review;
      try { review = await global.RevmanReader.parse(xml); }
      catch (e) {
        if (/\.xml$/i.test(name) && /^Not a RevMan file/.test(e.message)) { combined.skippedFiles.push(name); continue; }
        // One damaged file must not stop the others; it is named in the note.
        firstError = firstError || new Error(clean(name) + ": " + e.message);
        combined.unreadableFiles.push(name); continue;
      }
      reviews++;
      (review.unrecognisedNodes || []).forEach(function (n) { n.file = name; combined.unrecognisedNodes.push(n); });
      review.comparisons.forEach(function (c) {
        c.name = clean(name) + (review.title ? " (" + clean(review.title) + ")" : "") + " / " + c.name;
        combined.comparisons.push(c);
      });
    }
    if (!reviews) throw firstError || new Error("No RevMan review document was found in this ZIP.");
    return combined;
  }
  function recognises(bytes, name) {
    if (/\.(rm5|rm6|revman)$/i.test(name)) return Promise.resolve(true);
    var raw = new TextDecoder().decode(bytes);
    if (/<COCHRANE_REVIEW(?:\s|>)/.test(raw)) return Promise.resolve(true);
    if (global.RevmanReader._isZip(bytes.buffer)) {
      return global.JSZip.loadAsync(bytes).then(function (zip) {
        // Office and OpenDocument files are ZIPs of XML too; the Excel reader opens them or says what to do.
        var office = zip.file("[Content_Types].xml") || zip.file("content.xml") || zip.file("xl/workbook.xml");
        return !office || Object.keys(zip.files).some(function (n) { return /\.(rm5|rm6|revman)$/i.test(n); });
      });
    }
    return Promise.resolve(false);
  }
  var api = { choices: choices, table: table, recognises: recognises, parse: parse };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmRevman = api;
})(typeof window !== "undefined" ? window : globalThis);
