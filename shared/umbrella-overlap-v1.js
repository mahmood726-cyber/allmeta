/* shared/umbrella-overlap-v1.js — primary-study overlap for umbrella reviews.
 *
 * Integrated from the UmbrellaEngine project. An umbrella review (a review of
 * reviews) double-counts evidence when the same primary studies appear in
 * several of the included reviews. The Corrected Covered Area (CCA; Pieper et
 * al. 2014) quantifies that overlap from the study×review citation matrix:
 *
 *     CCA = (N − r) / (r·c − r)
 *
 * N = total citations (Σ studies cited across reviews), r = unique primary
 * studies, c = reviews. Pieper's grooves: <5% slight, <10% moderate, <15% high,
 * ≥15% very high. High overlap means the reviews are NOT independent and a naive
 * pool over them inflates precision. No Ahmadmeta app quantified this.
 *
 * Pure + dual-mode (node-testable). Browser global: window.AlmUmbrellaOverlap.
 *
 * Input: reviews [{label, study_ids:[...]}]  (study ids: any stable token).
 * parseReviews(text) reads the page's text format, one review per line:
 * "Review label: id, id, ...". If any line separates its ids with commas or
 * semicolons, every line is split on those only and spaces inside an id are
 * kept ("Smith 2010" is one study, also on a line listing it alone); if no
 * line has a comma or semicolon, ids are split on whitespace. Lines starting
 * with # are skipped.
 */
(function (global) {
  "use strict";

  function classifyGroove(cca) {
    if (cca < 0.05) return "Slight";
    if (cca < 0.10) return "Moderate";
    if (cca < 0.15) return "High";
    return "Very High";
  }

  // Dictionaries have no prototype, so every token is an ordinary id: with {} "__proto__"
  // was lost and inherited names ("constructor", "toString") read as cited everywhere.
  function dict() { return Object.create(null); }

  function overlap(reviews) {
    var revs = reviews || [];
    // A review record must list its studies: one without ids would change c (and the CCA)
    // if it were filtered out, so it is refused by name instead.
    var empty = [];
    revs.forEach(function (r, ix) {
      var ids = r && Array.isArray(r.study_ids) ? r.study_ids.filter(function (id) { return String(id).trim() !== ""; }) : [];
      if (!ids.length) empty.push((r && r.label) || ("Review " + (ix + 1)));
    });
    if (empty.length) return { ok: false, error: "every review needs at least one study id; none listed for: " + empty.join(", ") };
    // An "id" made only of PMIDs / NCT numbers / DOIs with spaces between them is a space-separated list on a page read
    // by commas: counted as one study it would hide every match, so it is refused by name. ("Smith 2010" is a label.)
    for (var m = 0; m < revs.length; m++) for (var q = 0; q < revs[m].study_ids.length; q++) {
      if (/^(?:\d+|NCT\d+|10\.\d+\/\S+)(?:\s+(?:\d+|NCT\d+|10\.\d+\/\S+))+$/i.test(String(revs[m].study_ids[q]).trim()))
        return { ok: false, error: (revs[m].label || ("Review " + (m + 1))) + ": \u201c" + String(revs[m].study_ids[q]).trim() +
          "\u201d looks like several study ids separated by spaces; separate them with commas" };
    }
    var c = revs.length;
    if (c < 2) return { ok: false, error: "need ≥2 reviews to quantify overlap" };

    var sets = revs.map(function (r) {
      var s = dict(); r.study_ids.forEach(function (id) { id = String(id).trim(); if (id) s[id] = true; }); return s;
    });
    var all = dict(); sets.forEach(function (s) { for (var k in s) all[k] = true; });
    var r = Object.keys(all).length;
    var nTotal = 0; sets.forEach(function (s) { nTotal += Object.keys(s).length; });
    var denom = r * c - r;
    var cca = denom > 0 ? (nTotal - r) / denom : 0;
    cca = Math.max(0, Math.min(1, cca));

    // pairwise shared-study matrix
    var matrix = [], i, jj, k;
    for (i = 0; i < c; i++) {
      matrix[i] = [];
      for (jj = 0; jj < c; jj++) { var cnt = 0; for (k in sets[jj]) if (sets[i][k]) cnt++; matrix[i][jj] = cnt; }
    }
    // per-study citation frequency + the multiply-cited ones
    var freq = dict(); for (k in all) { var f = 0; for (i = 0; i < c; i++) if (sets[i][k]) f++; freq[k] = f; }
    var shared = Object.keys(freq).filter(function (id) { return freq[id] > 1; })
      .sort(function (a, b) { return freq[b] - freq[a]; });

    var groove = classifyGroove(cca);
    var verdict = "CCA " + (cca * 100).toFixed(1) + "% — " + groove + " overlap. " + (
      cca >= 0.15 ? "Very high overlap: the reviews are far from independent — pooling effect sizes across them double-counts the shared primary studies and inflates precision. Use a non-overlapping subset or report a citation-matrix-based correction."
        : cca >= 0.05 ? "Moderate/high overlap: account for the shared studies (e.g. restrict to non-overlapping reviews for any quantitative pool)."
          : "Slight overlap on aggregate. A low CCA does not establish that the reviews or their estimates are independent: two reviews can still share most of their studies, so inspect the pairwise matrix (and outcome-specific overlap)."
    ) + " The band uses the unrounded CCA, so a value just below a cut-off can display as the cut-off.";

    return {
      ok: true, cca: cca, groove: groove, nTotal: nTotal, nUnique: r, nReviews: c,
      labels: revs.map(function (rr, ix) { return rr.label || ("Review " + (ix + 1)); }),
      matrix: matrix, frequency: freq, sharedCount: shared.length, mostShared: shared.slice(0, 10), verdict: verdict
    };
  }

  function parseReviews(text) {
    var lines = [];
    String(text || "").split(/\r?\n/).forEach(function (ln) {
      ln = ln.trim(); if (!ln || ln[0] === "#") return;
      var idx = ln.indexOf(":");
      lines.push({ label: idx >= 0 ? ln.slice(0, idx).trim() : "", rest: idx >= 0 ? ln.slice(idx + 1) : ln });
    });
    var delim = lines.some(function (l) { return /[,;]/.test(l.rest); }) ? /[,;]/ : /\s+/;
    var out = [];
    lines.forEach(function (l) {
      var ids = l.rest.split(delim).map(function (s) { return s.replace(/\s+/g, " ").trim(); }).filter(Boolean);
      // a "Label:" line with no ids is kept (empty) so overlap() refuses it by name
      if (ids.length || l.label) out.push({ label: l.label, study_ids: ids });
    });
    return out;
  }

  // Ids that differ only in case, in the way a DOI is written (doi:, https://doi.org/), in a PMID prefix or in the space
  // inside an NCT/PMID label. overlap() compares ids exactly, so such a pair counts as two studies. Returns the groups as written.
  function idKey(s) {
    return String(s).toLowerCase().trim()
      .replace(/^(?:https?:\/\/)?(?:dx\.|www\.)?doi\.org\//, "").replace(/^doi\s*:?\s*(?=10\.)/, "")
      .replace(/^(?:https?:\/\/)?pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)\/?$/, "$1").replace(/^pmid\s*:?\s*(?=\d+$)/, "")
      .replace(/^nct\s+(?=\d+$)/, "nct");
  }
  function lookAlikes(reviews) {
    var by = Object.create(null), order = [];
    (reviews || []).forEach(function (r) {
      (r.study_ids || []).forEach(function (id) {
        var k = idKey(id);
        if (!by[k]) { by[k] = []; order.push(k); }
        if (by[k].indexOf(String(id)) < 0) by[k].push(String(id));
      });
    });
    return order.filter(function (k) { return by[k].length > 1; }).map(function (k) { return by[k]; });
  }

  function duplicateLabels(reviews) {
    var seen = new Set(), duplicates = new Set();
    reviews.forEach(function (r) { if (r.label && seen.has(r.label)) duplicates.add(r.label); seen.add(r.label); });
    return Array.from(duplicates).map(function (label) { return 'Duplicate review label: ' + label + '. These rows are counted as separate reviews; check their labels.'; });
  }
  var api = { overlap: overlap, classifyGroove: classifyGroove, parseReviews: parseReviews, lookAlikes: lookAlikes, duplicateLabels: duplicateLabels };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmUmbrellaOverlap = api;
})(typeof window !== "undefined" ? window : globalThis);
