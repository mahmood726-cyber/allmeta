/* AlmEtd: logic for the Evidence to Decision (EtD) page. Browser and node (module.exports).
 *   CRITERIA            the 12 GRADE EtD criteria with answer options (short labels, own wording of the questions).
 *   tally(votes, id)    panel votes on one criterion: counts, leading answer, share, whether the agreement level is met.
 *   suggest(state)      a SUGGESTED direction and strength with the rule and the judgements used. A prompt, never a decision.
 *   check(state)        prompts where the record is incomplete or contradicts itself. Never blocks anything.
 *   wording(state)      sentence in the usual GRADE form ("recommends" strong, "suggests" conditional).
 *   fromSof / fromHta   copy facts from a Summary of Findings export or an HTA result into the evidence column.
 *   toMarkdown / toHtml / merge / blank
 * The committee decides. Nothing here sets a judgement or a recommendation; suggestions are shown beside the panel's choice. */
(function (global) {
  "use strict";
  var NA = "dk";
  function o(v, label, score) { return { v: v, label: label, score: score }; }
  var YN = [o("no", "No", -2), o("pno", "Probably no", -1), o("pyes", "Probably yes", 1), o("yes", "Yes", 2), o("varies", "Varies", 0), o(NA, "Don't know", 0)];
  var SIZE_UP = [o("trivial", "Trivial", 0), o("small", "Small", 1), o("moderate", "Moderate", 2), o("large", "Large", 3), o("varies", "Varies", 0), o(NA, "Don't know", 0)];
  var SIZE_DOWN = [o("large", "Large", 3), o("moderate", "Moderate", 2), o("small", "Small", 1), o("trivial", "Trivial", 0), o("varies", "Varies", 0), o(NA, "Don't know", 0)];
  var FAVOUR = [o("fc", "Favours the comparison", -2), o("pfc", "Probably favours the comparison", -1), o("neither", "Does not favour either", 0), o("pfi", "Probably favours the intervention", 1), o("fi", "Favours the intervention", 2), o("varies", "Varies", 0), o(NA, "Don't know", 0)];
  var CRITERIA = [
    { id: "problem", label: "Problem", q: "Is the condition a priority?", options: YN },
    { id: "desirable", label: "Desirable effects", q: "How large are the desirable effects of the intervention?", options: SIZE_UP },
    { id: "undesirable", label: "Undesirable effects", q: "How large are the undesirable effects?", options: SIZE_DOWN },
    { id: "certainty", label: "Certainty of the evidence", q: "What is the overall certainty of the evidence of effects?", options: [o("high", "High", 4), o("moderate", "Moderate", 3), o("low", "Low", 2), o("verylow", "Very low", 1), o("none", "No included studies", 0)] },
    { id: "values", label: "Values", q: "Is there important uncertainty about, or variability in, how much people value the main outcomes?", options: [o("imp", "Important uncertainty or variability", -2), o("pimp", "Possibly important uncertainty or variability", -1), o("pnoimp", "Probably no important uncertainty or variability", 1), o("noimp", "No important uncertainty or variability", 2), o("none", "No known undesirable outcomes", 0)] },
    { id: "balance", label: "Balance of effects", q: "Does the balance between desirable and undesirable effects favour the intervention or the comparison?", options: FAVOUR },
    { id: "resources", label: "Resources required", q: "How large are the resource requirements (costs)?", options: [o("lc", "Large costs", -2), o("mc", "Moderate costs", -1), o("neg", "Negligible costs and savings", 0), o("ms", "Moderate savings", 1), o("ls", "Large savings", 2), o("varies", "Varies", 0), o(NA, "Don't know", 0)] },
    { id: "rescert", label: "Certainty of the evidence on required resources", q: "What is the certainty of the evidence on resource requirements?", options: [o("high", "High", 4), o("moderate", "Moderate", 3), o("low", "Low", 2), o("verylow", "Very low", 1), o("none", "No included studies", 0)] },
    { id: "costeff", label: "Cost-effectiveness", q: "Does the cost-effectiveness favour the intervention or the comparison?", options: FAVOUR.concat([o("noneval", "No included studies", 0)]) },
    { id: "equity", label: "Equity", q: "What would be the impact on health equity?", options: [o("red", "Reduced", -2), o("pred", "Probably reduced", -1), o("pnone", "Probably no impact", 0), o("pinc", "Probably increased", 1), o("inc", "Increased", 2), o("varies", "Varies", 0), o(NA, "Don't know", 0)] },
    { id: "accept", label: "Acceptability", q: "Is the intervention acceptable to key stakeholders?", options: YN },
    { id: "feasible", label: "Feasibility", q: "Is the intervention feasible to implement?", options: YN }
  ];
  var REC_TYPES = [
    { v: "strong_for", label: "Strong recommendation for the intervention", verb: "recommends", dir: 1, strong: true },
    { v: "cond_for", label: "Conditional recommendation for the intervention", verb: "suggests", dir: 1, strong: false },
    { v: "cond_either", label: "Conditional recommendation for either the intervention or the comparison", verb: "suggests either", dir: 0, strong: false },
    { v: "cond_against", label: "Conditional recommendation against the intervention", verb: "suggests against", dir: -1, strong: false },
    { v: "strong_against", label: "Strong recommendation against the intervention", verb: "recommends against", dir: -1, strong: true },
    { v: "none", label: "No recommendation (more evidence needed)", verb: "makes no recommendation on", dir: 0, strong: false }
  ];
  function critById(id) { for (var i = 0; i < CRITERIA.length; i++) if (CRITERIA[i].id === id) return CRITERIA[i]; return null; }
  function optOf(id, v) { var c = critById(id); if (!c) return null; for (var i = 0; i < c.options.length; i++) if (c.options[i].v === v) return c.options[i]; return null; }
  function recOf(v) { for (var i = 0; i < REC_TYPES.length; i++) if (REC_TYPES[i].v === v) return REC_TYPES[i]; return null; }
  function str(x) { return typeof x === "string" ? x : (typeof x === "number" && isFinite(x)) || typeof x === "boolean" ? String(x) : ""; }
  function blank() {
    var cr = {}; CRITERIA.forEach(function (c) { cr[c.id] = { judgement: "", evidence: "", considerations: "" }; });
    return { _schema: "etd-v1", title: "", population: "", intervention: "", comparator: "", setting: "", perspective: "",
      outcomes: [], hta: {}, thresholds: "", appraisal: {}, coi: [], comments: [], living: null, members: [], threshold: 0.7, criteria: cr, votes: {},
      refs: [], adapt: { mode: "", source: "", sourceRec: "", reasons: "", changes: "", changed: {} },
      rec: { type: "", rationale: "", paradigmatic: "", conditions: "", implementation: "", monitoring: "", research: "" } };
  }
  function judgement(state, id) { var c = state && state.criteria && state.criteria[id]; return c ? str(c.judgement) : ""; }
  function score(state, id) { var op = optOf(id, judgement(state, id)); return op ? op.score : null; }

  // Panel votes: votes[member][criterionId] = option value. Share = votes for the leading answer / all votes cast on it.
  function tally(votes, id, threshold) {
    var counts = {}, n = 0, m;
    for (m in (votes || {})) { if (!Object.prototype.hasOwnProperty.call(votes, m)) continue;
      var v = votes[m] && votes[m][id]; if (v && optOf(id, v)) { counts[v] = (counts[v] || 0) + 1; n++; } }
    var lead = "", best = 0, tie = false, k;
    for (k in counts) { if (counts[k] > best) { best = counts[k]; lead = k; tie = false; } else if (counts[k] === best) tie = true; }
    var thr = isFinite(threshold) && threshold > 0 && threshold <= 1 ? threshold : 0.7;
    var share = n ? best / n : 0;
    return { n: n, counts: counts, lead: tie ? "" : lead, tie: tie, share: share, threshold: thr, agreed: n > 0 && !tie && share >= thr };
  }

  // The suggestion follows the balance judgement and the certainty only; the other criteria are shown as prompts in check().
  function suggest(state) {
    var bal = judgement(state, "balance"), s = score(state, "balance"), cert = judgement(state, "certainty");
    if (!bal) return { direction: null, strength: null, rec: "", rule: "Judge the balance of effects first; no suggestion is made until then.", reasons: [] };
    if (bal === "varies" || bal === NA || s === null) return { direction: null, strength: null, rec: "", rule: "The balance is '" + (optOf("balance", bal) || {}).label + "', so no direction is suggested.", reasons: [] };
    var reasons = [];
    if (s === 0) return { direction: 0, strength: "conditional", rec: "cond_either", rule: "The balance favours neither option; a recommendation for only one of them would need another reason, which the panel states. This is a prompt for the panel, not a decision.", reasons: [] };
    var dir = s > 0 ? 1 : -1, clear = Math.abs(s) === 2;
    var certHigh = cert === "high" || cert === "moderate";
    var rule = "Balance '" + optOf("balance", bal).label + "'";
    var strong = clear && certHigh;
    if (!clear) reasons.push("the balance is only 'probably' in one direction");
    if (clear && !certHigh) reasons.push("certainty of the evidence is " + (cert ? (optOf("certainty", cert) || {}).label.toLowerCase() : "not judged"));
    ["costeff", "resources", "equity", "accept", "feasible", "values"].forEach(function (id) {
      var sc = score(state, id), j = judgement(state, id);
      if (j && sc !== null) {
        if (id === "values" && sc <= -1) reasons.push("values: " + optOf(id, j).label.toLowerCase());
        else if ((id === "accept" || id === "feasible") && sc < 0 && dir > 0) /* a reason against the intervention, so it does not weaken a recommendation against it */ reasons.push(CRITERIA.filter(function (c) { return c.id === id; })[0].label.toLowerCase() + ": " + optOf(id, j).label.toLowerCase());
        else if ((id === "costeff" || id === "resources" || id === "equity") && sc !== 0 && ((sc > 0) !== (dir > 0))) reasons.push(CRITERIA.filter(function (c) { return c.id === id; })[0].label.toLowerCase() + " points the other way (" + optOf(id, j).label.toLowerCase() + ")");
      }
    });
    if (reasons.length && strong) strong = false;
    var rec = dir > 0 ? (strong ? "strong_for" : "cond_for") : (strong ? "strong_against" : "cond_against");
    rule += strong ? " with a clear direction, moderate or high certainty and no criterion pointing the other way: a strong recommendation is the usual choice."
      : "; a conditional recommendation is the usual choice because " + (reasons.join("; ") || "the conditions for a strong one are not all met") + ".";
    return { direction: dir, strength: strong ? "strong" : "conditional", rec: rec, rule: rule + " This is a prompt for the panel, not a decision.", reasons: reasons };
  }

  // Prompts, each {level:"warn"|"note", text}. They never stop an export.
  function checkCore(state) {
    var out = [], r = (state && state.rec) || {}, rt = recOf(r.type), unset = [], dk = [];
    CRITERIA.forEach(function (c) { var j = judgement(state, c.id); if (!j) unset.push(c.label); else if (j === NA) dk.push(c.label); });
    if (unset.length) out.push({ level: "note", text: unset.length + " of 12 criteria have no judgement yet: " + unset.join(", ") + "." });
    if (dk.length) out.push({ level: "note", text: "Judged \"Don't know\": " + dk.join(", ") + ". Say in the evidence column what would settle it." });
    var bt = tally(state.votes, "balance", state.threshold);
    if (bt.n > 0 && !bt.agreed) out.push({ level: "warn", text: "Panel votes on the balance of effects are below the agreement level (" + Math.round(bt.share * 100) + "% for the leading answer, level " + Math.round(bt.threshold * 100) + "%). Record how the disagreement was settled." });
    if (!rt) { out.push({ level: "note", text: "No recommendation chosen yet." }); return out; }
    var cert = judgement(state, "certainty"), bal = score(state, "balance"), sg = suggest(state);
    if (rt.strong && (cert === "low" || cert === "verylow" || cert === "none") && !str(r.paradigmatic).trim())
      out.push({ level: "warn", text: "A strong recommendation with " + (cert === "none" ? "no" : cert === "low" ? "low" : "very low") + " certainty needs its reason stated (a paradigmatic situation such as a life-threatening condition with no alternative, or a clear and large balance with serious harm from the comparison)." });
    if (bal !== null && rt.dir !== 0 && bal !== 0 && ((bal > 0) !== (rt.dir > 0)) && !str(r.rationale).trim())
      out.push({ level: "warn", text: "The recommendation goes against the balance judgement (" + optOf("balance", judgement(state, "balance")).label.toLowerCase() + "). Give the reason in the rationale." });
    if (sg.rec && rt.dir !== 0 && sg.rec !== r.type && !str(r.rationale).trim())
      out.push({ level: "note", text: "The panel's choice differs from the usual one for these judgements (" + recOf(sg.rec).label.toLowerCase() + "). A line in the rationale helps readers." });
    if (rt.dir > 0) {
      ["costeff", "resources"].forEach(function (id) { var sc = score(state, id); if (sc !== null && sc < 0 && !str(r.rationale).trim())
        out.push({ level: "note", text: "Recommending for the intervention while " + CRITERIA.filter(function (c) { return c.id === id; })[0].label.toLowerCase() + " is judged '" + optOf(id, judgement(state, id)).label.toLowerCase() + "': say why in the rationale." }); });
    }
    if (!rt.strong && rt.dir !== 0 && !str(r.conditions).trim()) out.push({ level: "note", text: "A conditional recommendation should say under what conditions it applies." });
    return out;
  }


  // Panel mode: competing-interest declarations (one row per member) and a comment log. Prompts only.
  var COI_STATUS = [["", "Not recorded"], ["none", "No competing interests"], ["has", "Has interests (describe)"]];
  function panelCheck(state) {
    var out = [], rows = Array.isArray(state.coi) ? state.coi : [], by = {}, names = Object.keys(state.votes || {}), miss = [], nom = [];
    rows.forEach(function (r) { if (r && str(r.member).trim()) by[str(r.member).trim()] = r; });
    names.forEach(function (n) { var r = by[n]; if (!r || !r.status) miss.push(n); });
    if (miss.length) out.push({ level: "note", text: "No competing-interest declaration recorded for: " + miss.join(", ") + "." });
    rows.forEach(function (r) { if (r && r.status === "has" && !str(r.managed).trim()) nom.push(str(r.member).trim() || "(unnamed)"); });
    if (nom.length) out.push({ level: "warn", text: "Declared interests with no note on how they were managed (for example abstained, did not vote on the affected criteria): " + nom.join(", ") + "." });
    return out;
  }
  // Living-evidence alert from an EvidenceOS report (schema evidenceos.report.*). Only the counts, topic and dates are kept.
  function fromEvidenceOs(rep) {
    if (!rep || typeof rep !== "object" || typeof rep.schema !== "string" || !/^evidenceos\.report\./.test(rep.schema) || !rep.summary || typeof rep.summary !== "object" || Array.isArray(rep.summary)) return null;
    var cnt = function (k) { var v = rep.summary[k]; return typeof v === "number" && isFinite(v) && v >= 0 && Math.floor(v) === v ? v : null; };
    var d = str(rep.generated_at); if (!/^\d{4}-\d{2}-\d{2}/.test(d)) d = "";
    return { topic: str(rep.topic && typeof rep.topic === "object" ? rep.topic.name || rep.topic.title || "" : rep.topic).slice(0, 200), generated: d.slice(0, 10), newPublications: cnt("new_publications_since_anchor"), newTrialUpdates: cnt("new_trial_updates_since_anchor"), verdict: str(rep.summary.verdict).slice(0, 100) };
  }
  function livingCheck(state) {
    var l = state.living; if (!l || typeof l !== "object") return [];
    var np = l.newPublications, nt = l.newTrialUpdates, when = l.generated ? " (report of " + l.generated + ")" : "";
    var known = function (v) { return typeof v === "number" && isFinite(v) && v >= 0; };
    if (!known(np) && !known(nt)) return [{ level: "note", text: "The evidence-watch report has no usable counts of new publications or trial updates." }];
    var q = function (v, what) { return known(v) ? v + " new " + what : "an unknown number of new " + what + " (not in the report)"; };
    var tail = "since the report's own anchor date";
    if ((known(np) && np > 0) || (known(nt) && nt > 0))
      return [{ level: "warn", text: "Evidence watch" + when + ": " + q(np, "publication candidate(s)") + " and " + q(nt, "trial record update(s)") + " " + tail + ". Check whether they change the pooled result before relying on this recommendation. The anchor date may differ from the date this recommendation was drafted." }];
    if (np === 0 && nt === 0) return [{ level: "note", text: "Evidence watch" + when + ": no new publications or trial updates " + tail + ". This does not show the search was complete." }];
    return [{ level: "note", text: "Evidence watch" + when + ": " + q(np, "publication candidate(s)") + " and " + q(nt, "trial record update(s)") + " " + tail + "; one count is missing, so no all-clear is given." }];
  }
  function check(state) { return checkCore(state).concat(livingCheck(state), panelCheck(state), niceCheck(state.hta, state.perspective), gradePrompts(state), appraisalCheck(state), importanceCheck(state), refCheck(state), adaptCheck(state)); }
  // ---- Checks against published methods. Prompts only: a field that was not recorded is "not recorded", never "wrong". ----
  // NICE reference case (health technology evaluations manual, economic evaluation): NHS and PSS costs, QALYs, 3.5% a year on costs and
  // health effects (1.5% only in narrow circumstances), horizon long enough for all important differences, PSA with CEAC and the
  // probability of cost-effectiveness at the threshold (25,000 to 35,000 per QALY from 2026; 20,000 to 30,000 before), a justified model structure.
  function niceCheck(h, perspective) {
    var out = [], g = function (k) { var v = num(h && h[k]); return isFinite(v) ? v : null; };
    if (!h || typeof h !== "object" || !Object.keys(h).length) return out;
    var d = g("discount_rate");
    if (d === null && h && h.discount_na === true) out.push({ level: "note", text: "NICE reference case: no discounting was applied because the time frame is one year or less, which is expected." });
    else if (d === null) out.push({ level: "note", text: "NICE reference case: the discount rate is not recorded (3.5% a year on costs and health effects)." });
    else if (d > 0.25 && d < 1) out.push({ level: "note", text: "NICE reference case: discount_rate " + d + " could be a fraction or a percent. Give it as a fraction (0.035) or a percent of 1 or more (3.5) so it can be checked against 3.5%." });
    else { var pct = d > 0 && d <= 0.25 ? d * 100 : d; pct = Math.round(pct * 1000) / 1000;
      if (pct === 1.5) out.push({ level: "note", text: "NICE reference case: 1.5% discounting is allowed only in narrow circumstances (a severe or fatal condition, restoration to near-full health, benefits sustained over a long time). Say which applies." });
      else if (pct !== 3.5) out.push({ level: "warn", text: "NICE reference case: the discount rate is " + pct + "%, not 3.5% a year. Say why, or show 3.5% as well." }); }
    if (g("horizon_years") === null) out.push({ level: "note", text: "NICE reference case: the time horizon is not recorded (long enough to capture all important differences, usually lifetime when survival or lasting benefits differ)." });
    if (!str(h.model_type).trim()) out.push({ level: "note", text: "NICE reference case: the model type is not recorded; its structure should be justified for this decision problem." });
    var W = ["20k", "25k", "30k", "35k"], anyOf = function (pre) { return W.some(function (w) { return g(pre + w) !== null; }); };
    // The HTA page's own findings travel with its result; the single discount_rate field is the cost rate only.
    var fl = Array.isArray(h.nice_reference_case_flags) ? h.nice_reference_case_flags.map(str) : [];
    if (fl.indexOf("placeholder_inputs_unchanged") >= 0) out.push({ level: "warn", text: "The HTA result was made with the page's example inputs, unchanged. It says nothing about this decision until the inputs are replaced." });
    if (fl.indexOf("reference_case_discount_departs") >= 0) out.push({ level: "warn", text: "NICE reference case: the HTA page reports that costs and QALYs were not both discounted at 3.5% a year. The rate shown here is the one for costs." });
    if (!anyOf("prob_ce_")) out.push({ level: "note", text: "NICE reference case: no probabilistic result is recorded (probability of cost-effectiveness at the threshold, acceptability curve, plane). NICE's standard range is 25,000 to 35,000 per QALY from 2026 (20,000 to 30,000 before)." });
    if (!anyOf("nmb_at_")) out.push({ level: "note", text: "NICE reference case: net health or monetary benefit at the threshold is not recorded (25,000 and 35,000 per QALY from 2026; 20,000 and 30,000 before)." });
    if ((anyOf("prob_ce_") || anyOf("nmb_at_")) && !["prob_ce_25k", "prob_ce_35k", "nmb_at_25k", "nmb_at_35k"].some(function (k) { return g(k) !== null; })) out.push({ level: "note", text: "The results are recorded at 20,000 or 30,000 per QALY only. NICE's standard range is 25,000 to 35,000 per QALY from 2026; add those if NICE's current range applies." });
    var pv = str(perspective).trim();
    if (pv && !/\bnhs\b|\bpss\b|national health service|personal social/i.test(pv)) out.push({ level: "note", text: "NICE reference case counts NHS and personal social services costs; the perspective here is '" + pv + "'. Wider costs belong in a separate analysis." });
    return out;
  }
  // GRADE Guidance 23 (certainty of cost and cost-effectiveness evidence) and 42 (decision thresholds for effect sizes).
  function gradePrompts(state) {
    var out = [], ce = judgement(state, "costeff"), rs = judgement(state, "resources"), rc = judgement(state, "rescert");
    var ceEv = str(state.criteria && state.criteria.costeff && state.criteria.costeff.evidence).trim();
    if ((ce && ce !== "noneval") || (rs && rs !== NA)) {
      if (!rc) out.push({ level: "note", text: "The certainty of the evidence on resources is not judged. GRADE Guidance 23 describes evidence profiles for cost-effectiveness evidence and how they enter an Evidence to Decision table." });
      if (ce && ce !== "noneval" && ce !== NA && !ceEv) out.push({ level: "note", text: "Cost-effectiveness is judged but no numbers are recorded in its evidence column (incremental cost and QALYs, ICER, what drove the uncertainty)." });
    }
    var mag = ["trivial", "small", "moderate", "large"], effJudged = mag.indexOf(judgement(state, "desirable")) >= 0 || mag.indexOf(judgement(state, "undesirable")) >= 0;
    if (effJudged && !str(state.thresholds).trim()) out.push({ level: "note", text: "The size of the effects is judged but no decision thresholds are stated. GRADE Guidance 42 describes outcome-specific thresholds for trivial, small, moderate and large effects (calculated from the outcome's value or surveyed from decision makers)." });
    return out;
  }
  // The six AGREE II domains, as short self-check prompts in this page's own words. This is not the AGREE II instrument and gives no score.
  var APPRAISAL = [
    { id: "scope", label: "Scope and purpose", q: "Are the objective, the health question and the population stated?" },
    { id: "stake", label: "Stakeholder involvement", q: "Were the relevant professions, patients and users involved, and their views sought?" },
    { id: "rigour", label: "Rigour of development", q: "Were the evidence search, the selection of evidence, the link from evidence to recommendation, review and updating described?" },
    { id: "clarity", label: "Clarity of presentation", q: "Are the recommendations specific, unambiguous and easy to find, with the options laid out?" },
    { id: "apply", label: "Applicability", q: "Are barriers, resources, monitoring and tools for use discussed?" },
    { id: "indep", label: "Editorial independence", q: "Are funding and every panel member's competing interests recorded and handled?" }
  ];
  var APPRAISAL_OPTS = [["", "Not assessed"], ["yes", "Yes"], ["partly", "Partly"], ["no", "No"]];
  function appraisalCheck(state) {
    var a = state.appraisal || {}, out = [], un = [], no = [];
    APPRAISAL.forEach(function (d) { var v = a[d.id]; if (!v) un.push(d.label); else if (v === "no" || v === "partly") no.push(d.label + " (" + v + ")"); });
    if (un.length < APPRAISAL.length && no.length) out.push({ level: "note", text: "Guideline self-check, to improve: " + no.join(", ") + "." });
    return out;
  }


  // ---- MAGICapp published guideline (the full published JSON, "jsonPath" of a public guideline) ----
  // Field names are those seen in one real published file (31 outcomes, 3 PICOs). Only what was seen is read; anything else is left out.
  // Nothing of the guideline's own text beyond the PICO question and outcome names is carried over, and recommendations are never imported.
  var PER1000 = { HUNDRED: 10, THOUSAND: 1, TEN_THOUSAND: 0.1, HUNDRED_THOUSAND: 0.01 };
  var QUALITY = { HIGH: "high", MODERATE: "moderate", LOW: "low", VERY_LOW: "very low" };
  var QRANK = { VERY_LOW: 1, LOW: 2, MODERATE: 3, HIGH: 4 };
  function nnum(x) { var v = typeof x === "number" ? x : typeof x === "string" && /^-?\d+(\.\d+)?$/.test(x.trim()) ? parseFloat(x) : NaN; return isFinite(v) ? v : NaN; }
  // Text fields can hold formatting tags; "<65 years" is not one.
  function own(t, k) { return Object.prototype.hasOwnProperty.call(t, k) ? t[k] : undefined; }
  // Input is cut first so a long run of "<a<a<a" cannot make the tag pattern slow.
  function plain(x, max) { return str(x).slice(0, Math.max(4000, max * 4)).replace(/<\/?[a-z][^>]*>/gi, " ").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim().slice(0, max); }
  function importance(l) { var m = /^LEVEL_(\d)$/.exec(str(l)); return m ? +m[1] : NaN; }
  function walkSections(secs, out, depth) {
    if (!Array.isArray(secs) || depth > 12) return;
    secs.forEach(function (sec) { if (!sec || typeof sec !== "object" || Array.isArray(sec)) return;
      (Array.isArray(sec.picos) ? sec.picos : []).forEach(function (p) { if (p && typeof p === "object" && !Array.isArray(p) && out.length < 100) out.push(p); });
      walkSections(sec.subSections, out, depth + 1); });
  }
  function fromMagicapp(g) {
    if (!g || typeof g !== "object" || Array.isArray(g) || !Array.isArray(g.sections)) return null;
    var raw = []; walkSections(g.sections, raw, 0); var picos = [];
    raw.forEach(function (p, i) {
      var oc = p.outcomes && typeof p.outcomes === "object" ? p.outcomes : {}, rows = [], texts = [], worstCrit = 9, unrated = 0;
      var rate = function (o, crit) { if (!crit) return; var k = own(QRANK, str(o.qualityOfEvidenceLevel)); if (!k) unrated++; else if (k < worstCrit) worstCrit = k; };
      // The certainty summary looks at every outcome (up to 5,000 per list); only the rows and text lines shown are capped at 200.
      ["dichotomousOutcomes", "continuousOutcomes", "nonPoolableOutcomes"].forEach(function (k) { (Array.isArray(oc[k]) ? oc[k] : []).slice(0, 5000).forEach(function (o) { if (o && typeof o === "object") rate(o, importance(o.importanceLevel) >= 7); }); });
      (Array.isArray(oc.dichotomousOutcomes) ? oc.dichotomousOutcomes : []).slice(0, 200).forEach(function (o) {
        if (!o || typeof o !== "object") return;
        var name = plain(o.outcome, 200), fu = plain(o.timeFrame || o.interventionStudyFollowUp || o.comparatorFollowUp, 60), ty = str(o.relativeEffectType), e = nnum(o.relativeEffect), lo = nnum(o.relativeEffectConfidenceLow), hi = nnum(o.relativeEffectConfidenceHigh);
        if (fu && name.toLowerCase().indexOf(fu.toLowerCase()) < 0) name += " (" + fu + ")";
        var q = own(QUALITY, str(o.qualityOfEvidenceLevel)), imp = importance(o.importanceLevel), crit = imp >= 7;
        var f = PER1000[str(o.comparatorEffectType)], ce = nnum(o.comparatorEffect), base = f && ce >= 0 && ce * f <= 1000 ? Math.round(ce * f * 1000) / 1000 : "";
        var say = (name || "Outcome") + (isFinite(imp) ? " (importance " + imp + "/9" + (crit ? ", critical" : "") + ")" : "") + (q ? ": certainty " + q : "");
        if (["RR", "OR", "HR"].indexOf(ty) >= 0 && isFinite(e) && isFinite(lo) && isFinite(hi) && lo > 0 && lo < hi && lo <= e && e <= hi)
          rows.push({ outcome: name, kind: "", effectType: ty, effect: String(e), ciLo: String(lo), ciHi: String(hi), baseline: base === "" ? "" : String(base), importance: imp >= 1 && imp <= 9 ? String(imp) : "", note: say });
        else texts.push(say + "; no usable ratio estimate with an interval, so no numbers were imported");
      });
      [["continuousOutcomes", "continuous outcome, no per-1,000 figure"], ["nonPoolableOutcomes", "not pooled in the guideline, no numbers imported"]].forEach(function (kind) {
        (Array.isArray(oc[kind[0]]) ? oc[kind[0]] : []).slice(0, 200).forEach(function (o) {
          if (!o || typeof o !== "object") return; var q = own(QUALITY, str(o.qualityOfEvidenceLevel)), imp = importance(o.importanceLevel);
          texts.push((plain(o.outcome, 200) || "Outcome") + (isFinite(imp) ? " (importance " + imp + "/9" + (imp >= 7 ? ", critical" : "") + ")" : "") + (q ? ": certainty " + q : "") + "; " + kind[1]);
        });
      });
      var wc = worstCrit < 9 ? Object.keys(QRANK).filter(function (k) { return QRANK[k] === worstCrit; })[0] : "";
      picos.push({ index: i, label: [p.population, p.intervention, p.comparator].map(function (x) { return plain(x, 80); }).join(" | "), population: plain(p.population, 300), intervention: plain(p.intervention, 300), comparator: plain(p.comparator, 300), setting: plain(p.setting, 300),
        rows: rows, texts: texts, lowestCritical: wc ? own(QUALITY, wc) : "", criticalUnrated: unrated });
    });
    return { picos: picos };
  }

  // The boxes of the page's own question that hold another text than the PICO about to be imported.
  function otherQuestion(state, p) {
    var n = function (x) { return str(x).toLowerCase().replace(/\s+/g, " ").trim(); };
    return ["population", "intervention", "comparator"].filter(function (k) { return n(state[k]) && n(p[k]) && n(state[k]) !== n(p[k]); });
  }
  // Put the rows of one imported MAGICapp PICO into the outcome list: same name and ratio type updates the numbers and keeps the
  // reader's good/bad choice and baseline risk (the imported baseline fills an empty one only). A guideline can list one outcome name
  // twice (two follow-up times), so each row is matched once: first with first, second with second.
  function mergeMagic(outcomes, rows) {
    var out = (outcomes || []).slice(), used = [], added = 0, updated = 0, left = 0;
    (rows || []).forEach(function (r) {
      var at = -1; out.forEach(function (x, i) { if (at < 0 && !used[i] && r.outcome && x.outcome === r.outcome && x.effectType === r.effectType) at = i; });
      used[at >= 0 ? at : out.length] = true;
      var v = { effect: r.effect, ciLo: r.ciLo, ciHi: r.ciHi };
      if (at >= 0) { out[at] = Object.assign({}, out[at], v, { importance: str(out[at].importance).trim() ? out[at].importance : str(r.importance), baseline: str(out[at].baseline).trim() ? out[at].baseline : r.baseline }); updated++; }
      else if (out.length >= 50) left++;
      else { out.push({ outcome: r.outcome, kind: "", effectType: r.effectType, effect: r.effect, ciLo: r.ciLo, ciHi: r.ciHi, baseline: r.baseline, importance: str(r.importance) }); added++; }
    });
    return { outcomes: out, added: added, updated: updated, left: left };
  }

  function wording(state) {
    var r = (state && state.rec) || {}, rt = recOf(r.type); if (!rt) return "";
    var iv = str(state.intervention).trim() || "[intervention]", cp = str(state.comparator).trim(), pop = str(state.population).trim() || "[population]";
    var cert = judgement(state, "certainty"), co = optOf("certainty", cert);
    var link = r.type === "cond_either" ? " or " + (cp || "[comparison]") : cp ? (rt.dir > 0 ? " rather than " : " compared with ") + cp : "";
    var sentence = "The panel " + rt.verb + " " + iv + link + " for " + pop + (str(state.setting).trim() ? " (" + str(state.setting).trim() + ")" : "") + ".";
    var tail = r.type === "none" ? "" : " (" + (rt.strong ? "strong" : "conditional") + " recommendation" + (co ? "; certainty of the evidence: " + co.label.toLowerCase() : "; certainty of the evidence not judged") + ")";
    return sentence.replace(/\.$/, "") + tail + ".";
  }

  // A ratio or a risk typed by the reader. "0,75" (decimal comma) is refused, not read as 75; "1,000" is a thousand.
  function typed(x) { var t = str(x).trim(); if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) && t.charAt(0) !== "0") t = t.replace(/,/g, ""); return /^(\d+\.?\d*|\.\d+)([eE][+-]?\d{1,3})?$/.test(t) ? parseFloat(t) : NaN; }
  function num(x) { var v = parseFloat(str(x).replace(/,/g, "")); return isFinite(v) ? v : NaN; }
  // Copy facts only. Judgements stay empty except the certainty row, which restates the certainty the SoF table already holds.
  function fromSof(snap, index) {
    var out = { certainty: null, evidence: "", outcomes: [] };
    var os = snap && snap.outcomes; if (!os || !os.length) return out;
    os.forEach(function (x) { out.outcomes.push(str(x.outcome)); });
    var x = os[Math.max(0, Math.min(os.length - 1, index | 0))];
    var parts = [];
    if (str(x.outcome)) parts.push(str(x.outcome));
    if (str(x.effect)) parts.push(str(x.effectType || "") + " " + str(x.effect) + (str(x.ciLo) || str(x.ciHi) ? " (95% CI " + str(x.ciLo) + " to " + str(x.ciHi) + ")" : ""));
    if (str(x.participants)) parts.push(str(x.participants) + " participants" + (str(x.studies) ? " in " + str(x.studies) + " studies" : ""));
    out.evidence = parts.join("; ");
    var cv = str(x.certainty); out.certainty = optOf("certainty", cv) ? cv : null;
    return out;
  }
  // The HTA fields this page keeps: plain values, plus the list of findings the HTA page attached.
  var HTA_KEYS = ["icer_per_qaly", "incremental_cost", "incremental_qaly", "nmb_at_20k", "nmb_at_25k", "nmb_at_30k", "nmb_at_35k", "prob_ce_20k", "prob_ce_25k", "prob_ce_30k", "prob_ce_35k", "budget_impact_year1", "discount_rate", "horizon_years", "model_type"];
  // A probability of cost-effectiveness is a fraction (0.55). A value above 1 up to 100 is read as a percent (55 means 55%); anything else is shown as sent.
  function probFrac(v) { return v > 1 && v <= 100 ? v / 100 : v; }
  function keepHta(o) {
    var r = {}; if (!o || typeof o !== "object" || Array.isArray(o)) return r;
    HTA_KEYS.forEach(function (k) { if (o[k] !== undefined && o[k] !== null && typeof o[k] !== "object") r[k] = o[k]; });
    var fl = Array.isArray(o.nice_reference_case_flags) ? o.nice_reference_case_flags.filter(function (x) { return typeof x === "string"; }).slice(0, 50).map(function (x) { return x.slice(0, 100); }) : [];
    if (fl.length) r.nice_reference_case_flags = fl;
    // A null discount rate with a time frame of one year or less means "not applicable" (nothing to discount), not "missing".
    var hz = num(o.horizon_years); if ((o.discount_rate === null || (o.discount_rate === undefined && o.discount_na === true)) && isFinite(hz) && hz > 0 && hz <= 1 && fl.indexOf("reference_case_discount_not_checked") < 0) r.discount_na = true;   // discount_na: this page's own saved copy, read again
    return r;
  }
  // Pooled results from another page (ma-pooled-v1). RR, OR and HR become outcome rows; anything else becomes a line of evidence text.
  // An outcome loaded again under the same name and ratio type gets the new numbers and keeps the panel's own entries.
  function fromPooled(list, outcomes) {
    var rows = (outcomes || []).slice(), texts = [], added = 0, updated = 0, left = 0;
    var r4 = function (x) { return String(+(+x).toPrecision(4)); },
      // Four significant digits unless rounding would move an end of the interval across 1 or onto the estimate; then more digits are kept.
      trio = function (e, lo, hi) { var sg = function (z) { return z < 1 ? -1 : z > 1 ? 1 : 0; };
        for (var p = 4; p <= 12; p++) { var f = function (z) { return +(+z).toPrecision(p); }, E2 = f(e), L = f(lo), H = f(hi);
          if (sg(E2) === sg(e) && sg(L) === sg(lo) && sg(H) === sg(hi) && (L < H) === (lo < hi) && (L < E2) === (lo < e) && (E2 < H) === (e < hi)) return [String(E2), String(L), String(H)]; }
        return [String(e), String(lo), String(hi)]; }, fin = function (x) { return typeof x === "number" && isFinite(x); };
    (Array.isArray(list) ? list : []).forEach(function (r) {
      if (!r || !fin(r.pointEstimate) || !fin(r.ciLo) || !fin(r.ciHi)) { left++; return; }
      var m = str(r.measure), nm = str(r.label).slice(0, 120), tr = trio(r.pointEstimate, r.ciLo, r.ciHi), v = { effect: tr[0], ciLo: tr[1], ciHi: tr[2] };
      if (r.scale === "ratio" && ["RR", "OR", "HR"].indexOf(m) >= 0) {
        var at = -1; rows.forEach(function (x, i) { if (nm && x.outcome === nm && x.effectType === m) at = i; });
        if (at >= 0) { rows[at] = Object.assign({}, rows[at], v); updated++; }
        else if (rows.length >= 50) left++;
        else { rows.push({ outcome: nm, kind: "", effectType: m, effect: v.effect, ciLo: v.ciLo, ciHi: v.ciHi, baseline: "" }); added++; }
      } else texts.push((nm || "Pooled result") + ": " + (m || (r.scale === "ratio" ? "ratio, type not stated," : "effect, measure not stated,")) + " " + v.effect + " (CI " + v.ciLo + " to " + v.ciHi + "; level not passed on)" + (r.k ? ", " + r.k + (r.k === 1 ? " study" : " studies") : "") + ". Not an RR, OR or HR, so no figure per 1,000 is worked out here.");
    });
    return { outcomes: rows, texts: texts, added: added, updated: updated, left: left };
  }
  function fromHta(h) {
    var out = { evidence: "", resources: "" };
    if (!h || typeof h !== "object") return out;
    var f = function (k) { return isFinite(num(h[k])) ? num(h[k]) : null; };
    var parts = [];
    // The sign of an ICER does not say which option is better, so say it from the two increments.
    var dc = f("incremental_cost"), dq = f("incremental_qaly"), ic = f("icer_per_qaly");
    if (dc !== null && dq !== null && dc <= 0 && dq >= 0 && (dc < 0 || dq > 0)) parts.push("the intervention dominates (no more costly, no fewer QALYs)");
    else if (dc !== null && dq !== null && dc >= 0 && dq <= 0 && (dc > 0 || dq < 0)) parts.push("the intervention is dominated (no less costly, no more QALYs)");
    else if (ic !== null && dc < 0 && dq < 0) parts.push("ICER " + ic + " saved per QALY lost");
    else if (ic !== null && ic < 0) parts.push("ICER " + ic + " per QALY (negative: one option dominates; the increments are needed to say which)");
    else if (ic !== null) parts.push("ICER " + ic + " per QALY");
    if (f("incremental_cost") !== null) parts.push("incremental cost " + f("incremental_cost"));
    if (f("incremental_qaly") !== null) parts.push("incremental QALYs " + f("incremental_qaly"));
    ["20k", "25k", "30k", "35k"].forEach(function (w) { var n = w.replace("k", ",000"); if (f("nmb_at_" + w) !== null) parts.push("net monetary benefit " + f("nmb_at_" + w) + " at " + n + " per QALY"); });
    ["20k", "25k", "30k", "35k"].forEach(function (w) { if (f("prob_ce_" + w) !== null) parts.push("probability cost-effective " + Math.round(probFrac(f("prob_ce_" + w)) * 1000) / 10 + "% at " + w.replace("k", ",000")); });
    if (str(h.model_type)) parts.push("model: " + str(h.model_type));
    if (f("discount_rate") !== null) parts.push("discount rate " + f("discount_rate"));
    if (f("horizon_years") !== null) parts.push("horizon " + f("horizon_years") + " years");
    out.evidence = parts.join("; ");
    if (f("budget_impact_year1") !== null) out.resources = "Budget impact in year 1: " + f("budget_impact_year1") + ".";
    if (h.nice_reference_case_flags && h.nice_reference_case_flags.length) out.evidence += (out.evidence ? "; " : "") + "reference-case flags: " + h.nice_reference_case_flags.map(str).join(", ");
    return out;
  }


  // Absolute effect per 1,000 from a ratio and a baseline risk (GRADE: RR x risk; OR through the odds; HR as 1-(1-risk)^HR).
  // Returns null when an input is missing or impossible. Differences are intervention minus comparison.
  function riskFrom(type, ratio, b) {
    if (!(ratio > 0) || !(b > 0 && b < 1)) return NaN;
    if (type === "RR") return Math.min(1, b * ratio);
    if (type === "OR") { var od = b / (1 - b) * ratio; return od / (1 + od); }
    if (type === "HR") return 1 - Math.pow(1 - b, ratio);
    return NaN;
  }
  function absolute(type, est, lo, hi, baselinePer1000) {
    var per = typed(baselinePer1000), b = per / 1000, e = typed(est), l = typed(lo), h = typed(hi);
    if (["RR", "OR", "HR"].indexOf(type) < 0 || !(b > 0 && b < 1) || !isFinite(e) || !isFinite(l) || !isFinite(h) || !(l > 0) || l > e || e > h) return null;   // an estimate outside its own interval is a typing slip
    // One decimal per 1,000, as before. A rare event (a baseline of 0.05 per 1,000, as in a guideline that counts per 100,000) would
    // then show a halving as "0 (0 to 0)": when the estimate's difference is not zero but rounds to it, enough decimals are kept
    // to show two digits of it (at most six).
    var raw = function (x) { return (riskFrom(type, x, b) - b) * 1000; }, de = Math.abs(raw(e)), dp = 1;
    if (de > 0 && de < 0.05) dp = Math.min(6, 1 + Math.ceil(-Math.log(de) / Math.LN10));
    // Below 1 per 1,000 the decimals also follow the baseline itself: 0.1 per 1,000 at RR 0.4 is 0.06 fewer, not "0.1 fewer, so 0 would".
    if (per < 1) dp = Math.max(dp, Math.min(6, 1 + Math.ceil(-Math.log(per) / Math.LN10 - 1e-9)));
    var q = Math.pow(10, dp), f = function (x) { return Math.round(raw(x) * q) / q; };
    var crosses = l <= 1 && h >= 1;
    return { baseline: per, diff: f(e), diffLo: f(l), diffHi: f(h), dp: dp, crosses: crosses, touches: crosses && (l === 1 || h === 1), capped: type === "RR" && b * h > 1 };
  }
  // One sentence for one outcome. kind "harm": the event is bad, so fewer events is a desirable effect; "benefit": the event is
  // good; anything else: not said yet, and the sentence does not call the effect desirable or undesirable.
  function outcomeLine(o) {
    var name = str(o.outcome).trim() || "this outcome", a = absolute(str(o.effectType), o.effect, o.ciLo, o.ciHi, o.baseline);
    if (!a) return name + ": absolute effect not computed (needs RR, OR or HR inside its interval, written with a decimal point, and a baseline risk per 1,000 between 0 and 1,000).";
    var w = function (d) { return d === 0 ? "0" : Math.abs(d) + (d < 0 ? " fewer" : " more"); };
    var t = name + ": " + w(a.diff) + (a.diff === 0 ? " fewer or more" : "") + " per 1,000 (95% CI " + w(a.diffLo) + " to " + w(a.diffHi) + "; from " + a.baseline + " per 1,000)";
    if (a.touches) t += "; the interval ends at no effect, so \"no difference\" can't be ruled out";
    else if (a.crosses) t += "; the interval includes no effect, so both a benefit and a harm are possible";
    else if (o.kind === "harm" || o.kind === "benefit") t += ", " + ((o.kind === "harm") === (num(o.effect) < 1) ? "a desirable" : "an undesirable") + " effect";
    else t += "; say whether the event is good or bad";
    if (a.capped) t += ". The risk ratio takes the risk above 1,000 per 1,000 at this baseline, so it was stopped there; check the baseline";
    return t + ".";
  }

  // A member name that would clash with an inherited property ("__proto__", "constructor", "toString", ...) is refused.
  function badName(n) { n = str(n).trim(); return !n || n in Object.prototype || n.length > 80; }
  // Merge one member's exported votes into the panel's votes. Returns the new votes object and the number of answers taken.
  function merge(votes, member, theirs) {
    var out = {}, k, taken = 0; for (k in (votes || {})) if (Object.prototype.hasOwnProperty.call(votes, k)) out[k] = Object.assign({}, votes[k]);
    var name = str(member).trim(); if (badName(name)) return { votes: out, taken: 0 };
    out[name] = out[name] || {};
    CRITERIA.forEach(function (c) { var v = theirs && theirs[c.id]; if (v && optOf(c.id, v)) { out[name][c.id] = v; taken++; } });
    return { votes: out, taken: taken };
  }


  // ---- Outcome importance (1 to 9), plain-language lines, references, adolopment record. Our own design; prompts only. ----
  function impNum(v) { var t = str(v).trim(); return /^[1-9]$/.test(t) ? +t : NaN; }
  function impClass(v) { var n = impNum(v); return isNaN(n) ? "" : n >= 7 ? "critical" : n >= 4 ? "important" : "limited"; }
  function impTag(o) { var n = impNum(o && o.importance); return isNaN(n) ? "" : " [" + impClass(n) + " for decisions, rated " + n + " of 9]"; }
  function importanceCheck(state) {
    var out = [], os = (state && Array.isArray(state.outcomes)) ? state.outcomes.filter(function (o) { return o && str(o.outcome).trim(); }) : [];
    if (!os.length) return out;
    var unrated = os.filter(function (o) { return isNaN(impNum(o.importance)); }), crit = os.filter(function (o) { return impClass(o.importance) === "critical"; });
    if (unrated.length) out.push({ level: "note", text: unrated.length + " of " + os.length + " outcomes have no importance rating (1 to 9, set by the panel before looking at results): " + unrated.map(function (o) { return str(o.outcome).trim(); }).join(", ") + "." });
    else if (!crit.length) out.push({ level: "note", text: "No outcome is rated critical (7 to 9). The overall certainty is usually taken from the critical outcomes, so say which outcomes drive the decision." });
    if (crit.length) out.push({ level: "note", text: "Critical outcomes: " + crit.map(function (o) { return str(o.outcome).trim(); }).join(", ") + ". The certainty judgement should rest on the lowest certainty among these, not on the best-supported outcome." });
    return out;
  }
  // "In plain words": one sentence per outcome for readers who do not read tables. Says nothing when the absolute effect cannot be computed.
  function plainLine(o, state) {
    var a = absolute(str(o.effectType), o.effect, o.ciLo, o.ciHi, o.baseline); if (!a) return "";
    var r1 = function (x) { var q = Math.pow(10, a.dp || 1); return Math.round(Math.max(0, Math.min(1000, x)) * q) / q; };
    var name = str(o.outcome).trim() || "this outcome", iv = str(state && state.intervention).trim() || "the intervention", cmp = str(state && state.comparator).trim() || "the comparison";
    var s = "Out of 1,000 people, about " + a.baseline + " would have " + name + " with " + cmp + ". With " + iv + ", about " + r1(a.baseline + a.diff) + " would (" + (a.diff === 0 ? "no change" : Math.abs(a.diff) + (a.diff < 0 ? " fewer" : " more")) + "; it could be " + r1(a.baseline + a.diffLo) + " to " + r1(a.baseline + a.diffHi) + (a.crosses ? ", which includes no difference" : "") + ")." + (a.capped ? " The risk ratio would take the risk above 1,000 per 1,000 at this baseline, so the numbers stop at 1,000; check the baseline." : "");
    return s;
  }
  function plainSummary(state) {
    var out = [], os = Array.isArray(state && state.outcomes) ? state.outcomes : [];
    os.forEach(function (o) { if (o && typeof o === "object") { var l = plainLine(o, state); if (l) out.push(l); } });
    var cj = judgement(state, "certainty"), co = optOf("certainty", cj);
    if (out.length && co && cj !== NA) out.push("How sure are we? " + (cj === "none" ? "No studies were found." : co.label + " certainty in the evidence."));
    return out;
  }
  var REF_RE = /\[R(\d{1,3})\]/g;
  function refList(state) { return Array.isArray(state && state.refs) ? state.refs.filter(function (r) { return r && typeof r === "object" && str(r.text).trim(); }) : []; }
  function citedIds(state) {
    var seen = {}, texts = [];
    CRITERIA.forEach(function (c) { var cc = (state.criteria || {})[c.id] || {}; texts.push(str(cc.evidence), str(cc.considerations)); });
    var r = state.rec || {}; ["rationale", "paradigmatic", "conditions", "implementation", "monitoring", "research"].forEach(function (k) { texts.push(str(r[k])); });
    texts.forEach(function (t) { var m; REF_RE.lastIndex = 0; while ((m = REF_RE.exec(t))) seen[+m[1]] = true; });
    return seen;
  }
  // Remove one reference and keep every citation pointing at the same source: later numbers move down by one, and a citation of the
  // removed entry becomes "[reference removed]". Changes the state; returns the number of citations of the removed entry.
  function removeRef(state, i) {
    var hit = 0, fix = function (t) { return str(t).replace(REF_RE, function (m, d) { var n = +d; if (n === i + 1) { hit++; return "[reference removed]"; } return n > i + 1 && n <= state.refs.length ? "[R" + (n - 1) + "]" : m; }); };
    if (!Array.isArray(state.refs) || !state.refs[i]) return 0;
    CRITERIA.forEach(function (c) { var cc = state.criteria[c.id]; cc.evidence = fix(cc.evidence); cc.considerations = fix(cc.considerations); });
    ["rationale", "paradigmatic", "conditions", "implementation", "monitoring", "research"].forEach(function (k) { state.rec[k] = fix(state.rec[k]); });
    state.refs.splice(i, 1); return hit;
  }
  function refCheck(state) {
    var out = [], refs = refList(state), cited = citedIds(state), ids = Object.keys(cited).map(Number);
    var missing = ids.filter(function (n) { return n < 1 || n > refs.length; });
    if (missing.length) out.push({ level: "warn", text: "Cited [R" + missing.join("], [R") + "] but the reference list has " + refs.length + " entries." });
    var uncited = []; refs.forEach(function (r, i) { if (!cited[i + 1]) uncited.push("R" + (i + 1)); });
    if (refs.length && uncited.length) out.push({ level: "note", text: "Not cited in any judgement or the recommendation: " + uncited.join(", ") + "." });
    return out;
  }
  var ADAPT_MODES = [["", "Not stated"], ["adopt", "Adopt a recommendation from another guideline as it stands"], ["adapt", "Adapt a recommendation from another guideline"], ["denovo", "New recommendation (de novo)"]];
  var ADAPT_ITEMS = [["population", "Population or setting differs"], ["options", "Intervention or comparator differs"], ["outcomes", "Outcomes or their importance differ"], ["evidence", "Newer or local evidence was added"], ["values", "Values and preferences differ"], ["resources", "Costs or resources differ"], ["feasibility", "Feasibility or acceptability differs"]];
  function adaptCheck(state) {
    var a = state && state.adapt && typeof state.adapt === "object" ? state.adapt : {}, out = [], m = str(a.mode);
    if (!m) return out;
    var changed = ADAPT_ITEMS.filter(function (i) { return a.changed && a.changed[i[0]] === true; });
    if ((m === "adopt" || m === "adapt") && !str(a.source).trim()) out.push({ level: "warn", text: "Name the source guideline and its recommendation (who, year, which recommendation) so readers can trace it." });
    if (m === "adopt" && changed.length) out.push({ level: "warn", text: "Marked as adopted as it stands, but " + changed.length + " difference(s) are ticked (" + changed.map(function (i) { return i[1].toLowerCase(); }).join("; ") + "). Either adapt it or untick them." });
    if (m === "adopt" && !changed.length && str(a.changes).trim()) out.push({ level: "warn", text: "Marked as adopted as it stands, but a change is described. Choose adapt, or remove the description." });
    if (m === "adapt" && !changed.length && !str(a.changes).trim()) out.push({ level: "warn", text: "Marked as adapted, but no difference from the source is ticked or described. Say what was changed and why." });
    if (m === "adapt" && changed.length && !str(a.reasons).trim()) out.push({ level: "note", text: "Say why the ticked differences justify a change from the source recommendation." });
    if (m === "denovo" && str(a.source).trim()) out.push({ level: "note", text: "A source guideline is named for a new recommendation; say how it was used, or change the route to adopt or adapt." });
    return out;
  }
  function extraMd(state) {
    var L = [], a = state.adapt || {}, refs = refList(state), ps = plainSummary(state);
    if (ps.length) { L.push("", "## In plain words", ""); ps.forEach(function (t) { L.push("- " + md(t)); }); }
    if (str(a.mode)) { var mo = ADAPT_MODES.filter(function (x) { return x[0] === a.mode; })[0]; if (mo) {
      L.push("", "## Source of the recommendation", "", "- Route: " + mo[1]); if (str(a.source).trim()) L.push("- Source: " + md(a.source)); if (str(a.sourceRec).trim()) L.push("- Source recommendation (paraphrased by the panel): " + md(a.sourceRec));
      var ch = ADAPT_ITEMS.filter(function (i) { return a.changed && a.changed[i[0]] === true; }); if (ch.length) L.push("- Differences: " + ch.map(function (i) { return md(i[1]); }).join("; "));
      if (str(a.changes).trim()) L.push("- What was changed: " + md(a.changes)); if (str(a.reasons).trim()) L.push("- Why: " + md(a.reasons)); } }
    if (refs.length) { L.push("", "## References", ""); refs.forEach(function (r, i) { L.push("- [R" + (i + 1) + "] " + md(r.text)); }); }
    return L;
  }
  function extraHtml(state) {
    var h = [], a = state.adapt || {}, refs = refList(state), ps = plainSummary(state);
    if (ps.length) h.push("<h2>In plain words</h2><ul>" + ps.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul>");
    if (str(a.mode)) { var mo = ADAPT_MODES.filter(function (x) { return x[0] === a.mode; })[0]; if (mo) {
      var ch = ADAPT_ITEMS.filter(function (i) { return a.changed && a.changed[i[0]] === true; }), li = ["Route: " + mo[1]];
      if (str(a.source).trim()) li.push("Source: " + str(a.source)); if (str(a.sourceRec).trim()) li.push("Source recommendation (paraphrased by the panel): " + str(a.sourceRec));
      if (ch.length) li.push("Differences: " + ch.map(function (i) { return i[1]; }).join("; ")); if (str(a.changes).trim()) li.push("What was changed: " + str(a.changes)); if (str(a.reasons).trim()) li.push("Why: " + str(a.reasons));
      h.push("<h2>Source of the recommendation</h2><ul>" + li.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul>"); } }
    if (refs.length) h.push("<h2>References</h2><ul>" + refs.map(function (r, i) { return "<li>[R" + (i + 1) + "] " + esc(r.text) + "</li>"; }).join("") + "</ul>");
    return h;
  }

  function esc(s) { return str(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
  function label(id, v) { var op = optOf(id, v); return op ? op.label : "Not judged"; }
  // Markdown: user text may not carry raw HTML or break a table cell.
  function md(x) { return str(x).replace(/\\/g, "\\\\").replace(/!\[/g, "!\\[").replace(/\]\(/g, "]\\(").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\|/g, "\\|").replace(/[\r\n]+/g, " "); }
  function toMarkdown(state) {
    var L = [], r = state.rec || {}, rt = recOf(r.type);
    L.push("# " + (md(state.title) || "Evidence to Decision"), "");
    L.push("DRAFT prepared for the guideline panel. The panel decides; nothing below is a recommendation until the panel adopts it.", "");
    [["Population", state.population], ["Intervention", state.intervention], ["Comparator", state.comparator], ["Setting", state.setting], ["Perspective", state.perspective]].forEach(function (p) { if (str(p[1]).trim()) L.push("- **" + p[0] + ":** " + md(str(p[1]).trim())); });
    if (state.outcomes && state.outcomes.length) { L.push("", "## Absolute effects", ""); state.outcomes.forEach(function (x) { L.push("- " + md(outcomeLine(x) + impTag(x))); }); }
    L.push("", "## Judgements", "", "| Criterion | Judgement | Panel votes | Evidence | Additional considerations |", "|---|---|---|---|---|");
    CRITERIA.forEach(function (c) { var cc = state.criteria[c.id] || {}, t = tally(state.votes, c.id, state.threshold), vs = "";
      if (t.n) vs = Object.keys(t.counts).map(function (k) { return label(c.id, k) + " " + t.counts[k]; }).join(", ") + " (" + (t.agreed ? "agreed" : "not agreed") + ")";
      L.push("| " + c.label + " | " + label(c.id, cc.judgement) + " | " + vs + " | " + md(cc.evidence) + " | " + md(cc.considerations) + " |"); });
    if (str(state.thresholds).trim()) L.push("", "**Decision thresholds used.** " + md(str(state.thresholds).trim()));
    var ap = state.appraisal || {}; if (APPRAISAL.some(function (d) { return ap[d.id]; })) { L.push("", "## Guideline self-check (after the AGREE II domains; no score)", ""); APPRAISAL.forEach(function (d) { L.push("- " + d.label + ": " + ({ yes: "yes", partly: "partly", no: "no" }[ap[d.id]] || "not assessed")); }); }
    if (Array.isArray(state.coi) && state.coi.length) { L.push("", "## Competing interests", ""); state.coi.forEach(function (r) { L.push("- " + md(r.member) + ": " + ({ none: "no competing interests", has: "has interests: " + md(r.detail) + (str(r.managed).trim() ? "; managed: " + md(r.managed) : "") }[r.status] || "not recorded")); }); }
    if (Array.isArray(state.comments) && state.comments.length) { L.push("", "## Comment log", ""); state.comments.forEach(function (c) { L.push("- " + md(c.date) + " " + md(c.who) + " (" + md(c.about) + "): " + md(c.text)); }); }
    if (state.living) { L.push("", "## Evidence watch", ""); livingCheck(state).forEach(function (c) { L.push("- " + md(c.text)); }); }
    extraMd(state).forEach(function (l) { L.push(l); });
    L.push("", "## Recommendation (draft)", "");
    if (rt) { L.push("**" + rt.label + "**", "", md(wording(state)), ""); } else L.push("Not yet chosen by the panel.", "");
    [["Rationale", r.rationale], ["Reason for a strong recommendation despite low certainty", r.paradigmatic], ["Conditions", r.conditions], ["Implementation considerations", r.implementation], ["Monitoring and evaluation", r.monitoring], ["Research priorities", r.research]].forEach(function (p) { if (str(p[1]).trim()) L.push("**" + p[0] + ".** " + md(str(p[1]).trim()), ""); });
    var ck = check(state); if (ck.length) { L.push("## Open points", ""); ck.forEach(function (c) { L.push("- " + md(c.text)); }); }
    return L.join("\n");
  }
  function toHtml(state) {
    var r = state.rec || {}, rt = recOf(r.type), h = [];
    h.push("<h1>" + esc(str(state.title) || "Evidence to Decision") + "</h1>", "<p><em>Draft prepared for the guideline panel. The panel decides; nothing below is a recommendation until the panel adopts it.</em></p>");
    var meta = [["Population", state.population], ["Intervention", state.intervention], ["Comparator", state.comparator], ["Setting", state.setting], ["Perspective", state.perspective]].filter(function (p) { return str(p[1]).trim(); });
    if (meta.length) h.push("<ul>" + meta.map(function (p) { return "<li><strong>" + p[0] + ":</strong> " + esc(str(p[1]).trim()) + "</li>"; }).join("") + "</ul>");
    if (state.outcomes && state.outcomes.length) h.push("<h2>Absolute effects</h2><ul>" + state.outcomes.map(function (x) { return "<li>" + esc(outcomeLine(x) + impTag(x)) + "</li>"; }).join("") + "</ul>");
    h.push("<h2>Judgements</h2><table border=\"1\" cellspacing=\"0\" cellpadding=\"4\"><tr><th>Criterion</th><th>Judgement</th><th>Panel votes</th><th>Evidence</th><th>Additional considerations</th></tr>");
    CRITERIA.forEach(function (c) { var cc = state.criteria[c.id] || {}, t = tally(state.votes, c.id, state.threshold), vs = "";
      if (t.n) vs = Object.keys(t.counts).map(function (k) { return label(c.id, k) + " " + t.counts[k]; }).join(", ") + " (" + (t.agreed ? "agreed" : "not agreed") + ")";
      h.push("<tr><td>" + esc(c.label) + "</td><td>" + esc(label(c.id, cc.judgement)) + "</td><td>" + esc(vs) + "</td><td>" + esc(cc.evidence) + "</td><td>" + esc(cc.considerations) + "</td></tr>"); });
    h.push("</table>");
    if (str(state.thresholds).trim()) h.push("<p><strong>Decision thresholds used.</strong> " + esc(str(state.thresholds).trim()) + "</p>");
    var ap = state.appraisal || {}; if (APPRAISAL.some(function (d) { return ap[d.id]; })) h.push("<h2>Guideline self-check (after the AGREE II domains; no score)</h2><ul>" + APPRAISAL.map(function (d) { return "<li>" + esc(d.label) + ": " + ({ yes: "yes", partly: "partly", no: "no" }[ap[d.id]] || "not assessed") + "</li>"; }).join("") + "</ul>");
    if (Array.isArray(state.coi) && state.coi.length) h.push("<h2>Competing interests</h2><ul>" + state.coi.map(function (r) { return "<li>" + esc(r.member) + ": " + esc({ none: "no competing interests", has: "has interests: " + str(r.detail) + (str(r.managed).trim() ? "; managed: " + str(r.managed) : "") }[r.status] || "not recorded") + "</li>"; }).join("") + "</ul>");
    if (Array.isArray(state.comments) && state.comments.length) h.push("<h2>Comment log</h2><ul>" + state.comments.map(function (c) { return "<li>" + esc(c.date) + " " + esc(c.who) + " (" + esc(c.about) + "): " + esc(c.text) + "</li>"; }).join("") + "</ul>");
    if (state.living) h.push("<h2>Evidence watch</h2><ul>" + livingCheck(state).map(function (c) { return "<li>" + esc(c.text) + "</li>"; }).join("") + "</ul>");
    extraHtml(state).forEach(function (x) { h.push(x); });
    h.push("<h2>Recommendation (draft)</h2>");
    if (rt) h.push("<p><strong>" + esc(rt.label) + "</strong></p><p>" + esc(wording(state)) + "</p>"); else h.push("<p>Not yet chosen by the panel.</p>");
    [["Rationale", r.rationale], ["Reason for a strong recommendation despite low certainty", r.paradigmatic], ["Conditions", r.conditions], ["Implementation considerations", r.implementation], ["Monitoring and evaluation", r.monitoring], ["Research priorities", r.research]].forEach(function (p) { if (str(p[1]).trim()) h.push("<p><strong>" + p[0] + ".</strong> " + esc(str(p[1]).trim()) + "</p>"); });
    var ck = check(state); if (ck.length) h.push("<h2>Open points</h2><ul>" + ck.map(function (c) { return "<li>" + esc(c.text) + "</li>"; }).join("") + "</ul>");
    return h.join("\n");
  }

  var api = { CRITERIA: CRITERIA, REC_TYPES: REC_TYPES, blank: blank, tally: tally, suggest: suggest, check: check, wording: wording,
    absolute: absolute, outcomeLine: outcomeLine, fromSof: fromSof, fromHta: fromHta, keepHta: keepHta, fromPooled: fromPooled, merge: merge, badName: badName, fromEvidenceOs: fromEvidenceOs, fromMagicapp: fromMagicapp, mergeMagic: mergeMagic, otherQuestion: otherQuestion, livingCheck: livingCheck, panelCheck: panelCheck, COI_STATUS: COI_STATUS, niceCheck: niceCheck, gradePrompts: gradePrompts, APPRAISAL: APPRAISAL, APPRAISAL_OPTS: APPRAISAL_OPTS, importanceCheck: importanceCheck, impClass: impClass, plainSummary: plainSummary, plainLine: plainLine, refCheck: refCheck, refList: refList, removeRef: removeRef, adaptCheck: adaptCheck, ADAPT_MODES: ADAPT_MODES, ADAPT_ITEMS: ADAPT_ITEMS, toMarkdown: toMarkdown, toHtml: toHtml, optOf: optOf, recOf: recOf, esc: esc };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else global.AlmEtd = api;
})(typeof window !== "undefined" ? window : globalThis);
