/* shared/living-search-v1.js — search and manual-extraction logic for living-meta.
 *
 * SEARCH: three public, CORS-enabled sources, called from the browser with fetch():
 *   ClinicalTrials.gov API v2, OpenAlex works, PubMed E-utilities (esearch + esummary).
 * Search returns IDENTITY records only (id, title, year, status, registered enrolment…).
 * It never returns an effect size: nothing is read out of abstracts or result tables.
 *
 * EXTRACTION: the reviewer types the numbers from the paper; computeEffect() turns
 * them into yi / vi with textbook formulas and REFUSES anything missing or impossible.
 * Nothing is auto-filled and nothing is guessed.
 *
 * Pure functions plus an injectable fetch, so it runs the same in Node (tests, offline
 * fixtures) and in the page. Browser global: window.LivingSearch.
 */
(function (global) {
  "use strict";
  var CTGOV = "https://clinicaltrials.gov/api/v2/studies";
  var OPENALEX = "https://api.openalex.org/works";
  var EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/";
  var Z975 = 1.959963984540054;
  var enc = encodeURIComponent;

  function normDoi(d) {
    if (!d) return null;
    var s = String(d).trim().toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, "").replace(/^doi:\s*/, "");
    return s || null;
  }
  function pmidOf(u) { var m = u && String(u).match(/(\d+)\s*$/); return m ? m[1] : null; }
  function yearOf(s) { var m = s && String(s).match(/(\d{4})/); return m ? Number(m[1]) : null; }

  // ---------------- ClinicalTrials.gov ----------------
  function buildCtgovUrl(p) {
    p = p || {}; var q = [];
    if (p.term) q.push("query.term=" + enc(p.term));
    if (p.condition) q.push("query.cond=" + enc(p.condition));
    if (p.intervention) q.push("query.intr=" + enc(p.intervention));
    if (p.status && (!Array.isArray(p.status) || p.status.length)) q.push("filter.overallStatus=" + enc([].concat(p.status).join(",")));
    q.push("pageSize=" + (p.pageSize || 100));
    if (p.pageToken) q.push("pageToken=" + enc(p.pageToken));
    q.push("countTotal=true");
    return CTGOV + "?" + q.join("&");
  }
  function parseCtgovStudy(s) {
    var ps = (s && s.protocolSection) || {}, id = ps.identificationModule || {}, st = ps.statusModule || {},
      cm = ps.conditionsModule || {}, dm = ps.designModule || {}, am = ps.armsInterventionsModule || {};
    return {
      source: "ctgov", id: id.nctId || null,
      title: id.briefTitle || id.officialTitle || "",
      status: st.overallStatus || null,
      startDate: (st.startDateStruct && st.startDateStruct.date) || null,
      year: yearOf(st.startDateStruct && st.startDateStruct.date),
      conditions: cm.conditions || [],
      interventions: (am.interventions || []).map(function (i) { return i.name; }),
      allocation: (dm.designInfo && dm.designInfo.allocation) || null,
      enrollment: (dm.enrollmentInfo && dm.enrollmentInfo.count) != null ? dm.enrollmentInfo.count : null,
      enrollmentType: (dm.enrollmentInfo && dm.enrollmentInfo.type) || null,
      hasResults: !!(s && s.hasResults),
      doi: null, pmid: null
    };
  }

  // ---------------- OpenAlex ----------------
  function buildOpenAlexUrl(query, o) {
    o = o || {};
    return OPENALEX + "?search=" + enc(query) + "&per-page=" + (o.perPage || 50) +
      "&select=" + enc("id,doi,title,publication_year,publication_date,type,ids,authorships,abstract_inverted_index") +
      "&cursor=" + enc(o.cursor || "*");
  }
  function rebuildAbstract(inv) {
    if (!inv) return "";
    var words = [];
    Object.keys(inv).forEach(function (w) { inv[w].forEach(function (pos) { words[pos] = w; }); });
    return words.filter(function (w) { return w != null; }).join(" ");
  }
  function parseOpenAlexWork(w) {
    return {
      source: "openalex", id: w.id || null, title: w.title || "",
      doi: normDoi(w.doi || (w.ids && w.ids.doi)), pmid: pmidOf(w.ids && w.ids.pmid),
      year: w.publication_year || yearOf(w.publication_date),
      authors: (w.authorships || []).map(function (a) { return a.author && a.author.display_name; }).filter(Boolean),
      abstract: rebuildAbstract(w.abstract_inverted_index), type: w.type || null
    };
  }

  // ---------------- PubMed ----------------
  function buildPubmedSearchUrl(term, o) {
    o = o || {};
    return EUTILS + "esearch.fcgi?db=pubmed&retmode=json&retmax=" + (o.retmax || 200) + "&term=" + enc(term);
  }
  function buildPubmedSummaryUrl(ids) { return EUTILS + "esummary.fcgi?db=pubmed&retmode=json&id=" + ids.join(","); }
  function parsePubmedSummary(j) {
    var r = (j && j.result) || {}, out = [];
    (r.uids || []).forEach(function (uid) {
      var x = r[uid]; if (!x) return;
      var doi = null; (x.articleids || []).forEach(function (a) { if (a.idtype === "doi") doi = normDoi(a.value); });
      out.push({ source: "pubmed", id: uid, pmid: String(uid), doi: doi, title: x.title || "", year: yearOf(x.pubdate),
        authors: (x.authors || []).map(function (a) { return a.name; }), journal: x.source || null });
    });
    return out;
  }

  // ---------------- fetch wrappers ----------------
  async function getJson(fetchFn, url) {
    var res = await fetchFn(url, { headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error("HTTP " + res.status + " from " + url.split("?")[0]);
    return res.json();
  }
  async function fetchCtgov(params, fetchFn, opts) {
    var maxPages = (opts && opts.maxPages) || 20, records = [], token = null, total = null, pages = 0, truncated = false;
    do {
      var j = await getJson(fetchFn, buildCtgovUrl(Object.assign({}, params, { pageToken: token })));
      if (pages === 0) total = j.totalCount != null ? j.totalCount : null;
      (j.studies || []).forEach(function (s) { records.push(parseCtgovStudy(s)); });
      token = j.nextPageToken || null; pages++;
      if (token && pages >= maxPages) { truncated = true; break; }
    } while (token);
    return { records: records, totalCount: total, pages: pages, truncated: truncated };
  }
  async function fetchOpenAlex(query, fetchFn, opts) {
    var maxPages = (opts && opts.maxPages) || 4, records = [], cursor = "*", total = null, pages = 0, truncated = false;
    do {
      var j = await getJson(fetchFn, buildOpenAlexUrl(query, { cursor: cursor, perPage: opts && opts.perPage }));
      if (pages === 0) total = j.meta && j.meta.count != null ? j.meta.count : null;
      (j.results || []).forEach(function (w) { records.push(parseOpenAlexWork(w)); });
      cursor = (j.meta && j.meta.next_cursor) || null; pages++;
      if (cursor && pages >= maxPages) { truncated = true; break; }
    } while (cursor && (j.results || []).length);
    return { records: records, totalCount: total, pages: pages, truncated: truncated };
  }
  async function fetchPubmed(term, fetchFn, opts) {
    var s = await getJson(fetchFn, buildPubmedSearchUrl(term, opts)), es = s.esearchresult || {},
      ids = es.idlist || [], total = Number(es.count || 0), recs = [];
    if (ids.length) recs = parsePubmedSummary(await getJson(fetchFn, buildPubmedSummaryUrl(ids)));
    return { records: recs, totalCount: total, pages: 1, truncated: total > ids.length };
  }

  // ---------------- dedupe (strong identifiers only) ----------------
  function dedupe(records) {
    var out = [], byDoi = {}, byPmid = {}, byNct = {};
    records.forEach(function (r) {
      var nct = r.source === "ctgov" ? r.id : null, doi = normDoi(r.doi), pmid = r.pmid || null, hit = null;
      if (doi && byDoi[doi] != null) hit = byDoi[doi];
      else if (pmid && byPmid[pmid] != null && !(doi && out[byPmid[pmid]].doi && out[byPmid[pmid]].doi !== doi)) hit = byPmid[pmid];
      else if (nct && byNct[nct] != null) hit = byNct[nct];
      if (hit == null) {
        var c = Object.assign({}, r, { doi: doi, sources: [r.source] }); out.push(c); hit = out.length - 1;
      } else {
        var t = out[hit]; if (t.sources.indexOf(r.source) < 0) t.sources.push(r.source);
        ["doi", "pmid", "year", "abstract"].forEach(function (k) { if (!t[k] && (k === "doi" ? doi : r[k])) t[k] = k === "doi" ? doi : r[k]; });
      }
      if (doi) byDoi[doi] = hit; if (pmid) byPmid[pmid] = hit; if (nct) byNct[nct] = hit;
    });
    return out;
  }
  function recordKey(r) { return r.id && r.source === "ctgov" ? r.id : (r.doi ? "doi:" + r.doi : (r.pmid ? "pmid:" + r.pmid : r.id)); }
  function diffAgainst(prevKeys, records) {
    var cur = records.map(recordKey), prev = prevKeys || [];
    return { newIds: cur.filter(function (k) { return prev.indexOf(k) < 0; }), removedIds: prev.filter(function (k) { return cur.indexOf(k) < 0; }) };
  }

  // ---------------- manual extraction -> yi, vi ----------------
  function isNum(x) { return typeof x === "number" && isFinite(x); }
  function bad(errors) { return { ok: false, errors: errors, warnings: [] }; }
  function computeEffect(e) {
    if (!e || typeof e !== "object") return bad(["No input."]);
    var errs = [], warns = [];
    if (e.type === "yi_se") {
      if (!isNum(e.yi)) errs.push("Estimate must be a number.");
      if (!isNum(e.se) || !(e.se > 0)) errs.push("Standard error must be a number above 0.");
      if (errs.length) return bad(errs);
      return { ok: true, scale: e.scale || "as entered", yi: e.yi, vi: e.se * e.se, errors: [], warnings: warns };
    }
    if (e.type === "ratio_ci") {
      if (![e.est, e.lo, e.hi].every(isNum) || !(e.est > 0 && e.lo > 0 && e.hi > 0)) return bad(["Ratio, lower and upper limits must be numbers above 0."]);
      if (!(e.lo <= e.est && e.est <= e.hi) || !(e.hi > e.lo)) return bad(["The 95% limits must bracket the estimate (lower ≤ estimate ≤ upper)."]);
      var l = Math.log(e.lo), h = Math.log(e.hi), se = (h - l) / (2 * Z975);
      if (Math.abs(Math.log(e.est) - (l + h) / 2) > 0.1 * (h - l)) warns.push("The interval is not symmetric on the log scale; the standard error is approximate.");
      return { ok: true, scale: "log ratio", yi: Math.log(e.est), vi: se * se, errors: [], warnings: warns };
    }
    if (e.type === "counts") {
      var a = e.a, n1 = e.n1, c = e.c, n2 = e.n2;
      if (![a, n1, c, n2].every(function (x) { return Number.isInteger(x); })) return bad(["Events and group sizes must all be whole numbers."]);
      if (n1 <= 0 || n2 <= 0 || a < 0 || c < 0 || a > n1 || c > n2) return bad(["Events must be between 0 and the group size."]);
      var b = n1 - a, d = n2 - c;
      if (a + c === 0 || b + d === 0) return bad(["No events (or all events) in both groups: this study carries no information on the ratio scale."]);
      if (a === 0 || b === 0 || c === 0 || d === 0) { a += 0.5; b += 0.5; c += 0.5; d += 0.5; n1 += 1; n2 += 1; warns.push("A zero cell: 0.5 added to every cell of this study."); }
      if (e.measure === "RR") return { ok: true, scale: "logRR", yi: Math.log((a / n1) / (c / n2)), vi: 1 / a - 1 / n1 + 1 / c - 1 / n2, errors: [], warnings: warns };
      if (e.measure === "OR") return { ok: true, scale: "logOR", yi: Math.log((a * d) / (b * c)), vi: 1 / a + 1 / b + 1 / c + 1 / d, errors: [], warnings: warns };
      return bad(["Measure must be OR or RR."]);
    }
    if (e.type === "md") {
      if (![e.m1, e.m2].every(isNum)) errs.push("Both means must be numbers.");
      if (![e.sd1, e.sd2].every(function (x) { return isNum(x) && x > 0; })) errs.push("Both standard deviations must be numbers above 0.");
      if (![e.n1, e.n2].every(function (x) { return Number.isInteger(x) && x > 1; })) errs.push("Both group sizes must be whole numbers above 1.");
      if (errs.length) return bad(errs);
      return { ok: true, scale: "MD", yi: e.m1 - e.m2, vi: e.sd1 * e.sd1 / e.n1 + e.sd2 * e.sd2 / e.n2, errors: [], warnings: warns };
    }
    return bad(["Unknown extraction type."]);
  }
  function poolableRows(rows) {
    if (!rows || !rows.length) return { ok: false, error: "No extracted rows." };
    var s = rows[0].scale;
    for (var i = 1; i < rows.length; i++) if (rows[i].scale !== s) return { ok: false, error: "Rows use different effect scales (" + s + " and " + rows[i].scale + "); they cannot be pooled together." };
    return { ok: true, scale: s, yi: rows.map(function (r) { return r.yi; }), vi: rows.map(function (r) { return r.vi; }) };
  }

  var api = { buildCtgovUrl: buildCtgovUrl, parseCtgovStudy: parseCtgovStudy, fetchCtgov: fetchCtgov,
    buildOpenAlexUrl: buildOpenAlexUrl, parseOpenAlexWork: parseOpenAlexWork, fetchOpenAlex: fetchOpenAlex,
    buildPubmedSearchUrl: buildPubmedSearchUrl, buildPubmedSummaryUrl: buildPubmedSummaryUrl, parsePubmedSummary: parsePubmedSummary, fetchPubmed: fetchPubmed,
    dedupe: dedupe, recordKey: recordKey, diffAgainst: diffAgainst, normDoi: normDoi, computeEffect: computeEffect, poolableRows: poolableRows };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.LivingSearch = api;
})(typeof window !== "undefined" ? window : globalThis);
