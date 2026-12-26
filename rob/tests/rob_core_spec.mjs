// Deterministic engine tests for shared/rob-core.js (exit 1 on any failure).
// Run: node rob/tests/rob_core_spec.mjs
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const RC = require("../../shared/rob-core.js");

let fails = 0;
function ok(cond, msg) { if (!cond) { console.error("FAIL: " + msg); fails++; } else console.log("ok - " + msg); }
function eq(a, b, msg) { ok(a === b, msg + " (got " + JSON.stringify(a) + ", want " + JSON.stringify(b) + ")"); }

// --- low-risk RCT text: should suggest low across randomization domains ----
const lowText = "The allocation sequence was computer-generated in permuted blocks of four, stratified by centre. "
  + "Allocation was concealed using sequentially numbered, opaque, sealed envelopes. "
  + "Participants and outcome assessors were blinded to treatment assignment. "
  + "The analysis was by intention-to-treat with no loss to follow-up. "
  + "The trial was prospectively registered (NCT01234567) and all pre-specified outcomes were reported.";

eq(RC.scoreDomain(lowText, RC.DOMAINS.sequence).judgment, "low", "computer-generated -> sequence low");
eq(RC.scoreDomain(lowText, RC.DOMAINS.allocation).judgment, "low", "opaque sealed envelopes -> allocation low");
eq(RC.scoreDomain(lowText, RC.DOMAINS.performance).judgment, "low", "blinded participants -> performance low");
eq(RC.scoreDomain(lowText, RC.DOMAINS.detection).judgment, "low", "blinded assessors -> detection low");
eq(RC.scoreDomain(lowText, RC.DOMAINS.attrition).judgment, "low", "ITT/no loss -> attrition low");
eq(RC.scoreDomain(lowText, RC.DOMAINS.reporting).judgment, "low", "registered/pre-specified -> reporting low");

const r2 = RC.suggestRoB2(lowText);
eq(r2.verdicts.overall, "low", "low-risk RCT -> RoB2 overall low");
ok(r2.support.D1 && r2.support.D1.length > 0, "D1 carries a supporting sentence");
ok(/computer|envelope|random/i.test(r2.support.D1), "D1 sentence mentions the cue it keyed on");

// --- high-risk text: quasi-random + open label -----------------------------
const highText = "Participants were allocated by alternation according to date of birth. "
  + "This was an open-label study with no blinding of participants or assessors.";
eq(RC.scoreDomain(highText, RC.DOMAINS.sequence).judgment, "high", "alternation/date of birth -> sequence high");
eq(RC.scoreDomain(highText, RC.DOMAINS.performance).judgment, "high", "open-label/no blinding -> performance high");

// --- negation guard: "not blinded" must not read as low --------------------
const negText = "Outcome assessors were not blinded to the allocated intervention.";
ok(RC.scoreDomain(negText, RC.DOMAINS.detection).judgment !== "low", "negated blinding not read as low");

// --- negation INSIDE the matched span (f1000/p39): the guard used to read only the text
// before the match, so "participants were not blinded" matched the "participants blinded"
// LOW cue (RoBBR full test: 10.1186/1475-2875-13-208, 10.1371/journal.pntd.0007323).
const negInside = "Field workers and participants were not blinded to treatment allocation.";
ok(RC.scoreDomain(negInside, RC.DOMAINS.performance).judgment !== "low", "participants were not blinded -> performance not low");
eq(RC.scoreDomain(negInside, RC.DOMAINS.performance).judgment, "high", "participants were not blinded -> performance high");
const negInside2 = "Participants and field staff were not blinded; laboratory staff were.";
eq(RC.scoreDomain(negInside2, RC.DOMAINS.performance).judgment, "high", "participants and staff not blinded -> performance high");
eq(RC.scoreDomain("Participants were blinded to group.", RC.DOMAINS.performance).judgment, "low", "participants blinded (no negation) stays low");

// --- no-signal text: unclear, low confidence -------------------------------
const vague = "We compared two treatments in patients with the condition over twelve weeks.";
eq(RC.scoreDomain(vague, RC.DOMAINS.sequence).judgment, "unclear", "no method described -> unclear");
ok(RC.scoreDomain(vague, RC.DOMAINS.sequence).confidence < 0.4, "unclear has low confidence");

// --- canonical domain mapping ----------------------------------------------
eq(RC.canonicalDomain("random sequence generation (selection bias)"), "sequence", "maps sequence");
eq(RC.canonicalDomain("allocation concealment (selection bias)"), "allocation", "maps allocation");
eq(RC.canonicalDomain("blinding of outcome assessment (detection bias) all outcomes"), "detection", "maps detection");
eq(RC.canonicalDomain("incomplete outcome data (attrition bias)"), "attrition", "maps attrition");

// --- ROBINS-I scaffold -----------------------------------------------------
const ri = RC.suggestRobinsI(lowText);
ok(ri.verdicts.D1 && ri.verdicts.overall, "ROBINS-I returns 7 domains + overall");
ok(["low", "moderate", "serious", "critical"].indexOf(ri.verdicts.overall) >= 0, "ROBINS-I overall in scale");

// --- Sterne overall logic --------------------------------------------------
eq(RC.overallRoB2({ D1: "low", D2: "low", D3: "low", D4: "low", D5: "low" }), "low", "all low -> low");
eq(RC.overallRoB2({ D1: "low", D2: "high", D3: "low", D4: "low", D5: "low" }), "high", "any high -> high");
eq(RC.overallRoB2({ D1: "low", D2: "some", D3: "low", D4: "low", D5: "low" }), "some", "any some -> some");

// --- RoB 2 D1 judge vs the RoB 2 full guidance (2019) Tables 3 and 4 -------
// Every answer combination against an implementation written from the tables:
//   1.2 N/PN -> High; 1.2 NI -> (1.3 Y/PY ? High : Some);
//   1.2 Y/PY -> (1.3 Y/PY or 1.1 N/PN ? Some : Low).
{
  const yy = v => v === "Y" || v === "PY", nn = v => v === "N" || v === "PN";
  const want = a => nn(a["1.2"]) ? "high" : a["1.2"] === "NI" ? (yy(a["1.3"]) ? "high" : "some")
    : (yy(a["1.3"]) || nn(a["1.1"])) ? "some" : "low";
  const D1 = RC.ROB2_DOMAINS.filter(d => d.id === "D1")[0];
  const V = ["Y", "PY", "PN", "N", "NI"];
  let bad = [];
  for (const a1 of V) for (const a2 of V) for (const a3 of V) {
    const a = { "1.1": a1, "1.2": a2, "1.3": a3 };
    if (D1.judge(a) !== want(a)) bad.push(JSON.stringify(a) + " got " + D1.judge(a) + " want " + want(a));
  }
  eq(bad.length, 0, "D1 judge matches guidance Table 4 for all 125 answer combinations" + (bad.length ? ": " + bad.slice(0, 4).join("; ") : ""));
  // Concealed allocation, sequence method not reported, no baseline table: Table 4 row 1 -> Low.
  const r = RC.suggestRoB2("Participants were randomised. Allocation was concealed using sequentially numbered, opaque, sealed envelopes.");
  eq(JSON.stringify(r.answers.D1), JSON.stringify({ "1.1": "NI", "1.2": "PY", "1.3": "NI" }), "concealed, method unreported -> 1.1 NI, 1.2 PY, 1.3 NI");
  eq(r.verdicts.D1, "low", "concealed allocation, method unreported -> D1 low (Table 4)");
}

// --- negation AFTER a cue, or anywhere earlier in its clause ---------------
// A low cue whose own clause negates it must not award Low; the domain is left
// unclear (Some concerns in RoB 2) with a warning that names the sentence.
{
  const warnFor = s => "negated cue: '" + s + "' \u2014 check manually";
  const ex = "Allocation was not concealed; opaque envelopes were not used.";
  let s = RC.scoreDomain(ex, RC.DOMAINS.allocation);
  eq(s.judgment, "unclear", "'opaque envelopes were not used' -> allocation not low");
  eq(JSON.stringify(s.warnings), JSON.stringify([warnFor(ex)]), "negated opaque cue -> warning naming the sentence");
  let r = RC.suggestRoB2(ex);
  eq(r.answers.D1["1.2"], "NI", "negated concealment -> 1.2 NI");
  eq(r.verdicts.D1, "some", "negated concealment -> D1 Some concerns");
  eq(JSON.stringify((r.warnings || {}).D1), JSON.stringify([warnFor(ex)]), "RoB 2 D1 carries the negated-cue warning");

  for (const t of ["Allocation was concealed using sealed opaque envelopes.", "allocation was concealed using sealed opaque envelopes"]) {
    s = RC.scoreDomain(t, RC.DOMAINS.allocation);
    eq(s.judgment, "low", "'" + t + "' -> allocation still low");
    eq((s.warnings || []).length, 0, "'" + t + "' -> no warning");
  }
  eq((RC.scoreDomain(lowText, RC.DOMAINS.allocation).warnings || []).length, 0, "low-risk RCT text -> no warning");

  s = RC.scoreDomain("Participants were not randomised.", RC.DOMAINS.sequence);
  ok(s.judgment !== "low", "'not randomised' -> sequence not low");
  eq(RC.suggestRoB2("Participants were not randomised.").verdicts.D1 !== "low", true, "'not randomised' -> D1 not low");
  const nr = "Participants were not randomised; a computer-generated list was not used.";
  s = RC.scoreDomain(nr, RC.DOMAINS.sequence);
  eq(s.judgment, "unclear", "'computer-generated list was not used' -> sequence unclear");
  eq(JSON.stringify(s.warnings), JSON.stringify([warnFor(nr)]), "negated computer-generated cue -> warning");

  const cnd = "It could not be determined whether allocation was concealed.";
  s = RC.scoreDomain(cnd, RC.DOMAINS.allocation);
  eq(s.judgment, "unclear", "'could not be determined whether allocation was concealed' -> unclear");
  eq(JSON.stringify(s.warnings), JSON.stringify([warnFor(cnd)]), "'could not be determined' -> warning");
  const dbl = "It is not clear that opaque envelopes were not used.";
  s = RC.scoreDomain(dbl, RC.DOMAINS.allocation);
  eq(s.judgment, "unclear", "double negative -> unclear");
  eq(JSON.stringify(s.warnings), JSON.stringify([warnFor(dbl)]), "double negative -> warning");
  const nn = "Neither participants nor personnel were blinded.";
  s = RC.scoreDomain(nn, RC.DOMAINS.performance);
  ok(s.judgment !== "low", "neither/nor -> performance not low");
  eq(JSON.stringify(s.warnings), JSON.stringify([warnFor(nn)]), "neither/nor -> warning");
  // A negation in another clause, or after a comma before the cue, is not this cue's.
  eq(RC.scoreDomain("No, the investigators said the sequence was computer-generated.", RC.DOMAINS.sequence).judgment, "low", "'No,' then cue -> still low");
}

// --- sentence boundaries: a period inside a URL/domain is not a sentence end;
//     a newline before the cue is.
eq(RC.sentenceAround("The trial was registered at ClinicalTrials.gov (NCT01234567) before enrolment. Next.", 14, 10),
   "The trial was registered at ClinicalTrials.gov (NCT01234567) before enrolment.", "ClinicalTrials.gov does not end the sentence");
eq(RC.sentenceAround("line one\nopaque here", 9, 6), "opaque here", "newline before the cue is a boundary");

console.log("\n" + (fails ? fails + " FAILURES" : "ALL PASS"));
process.exit(fails ? 1 : 0);
