// citation-dedup B25 (KNOWN_BUGS B25; P59): three silent wrong results in the deduplication page.
//   node --test tests/b9_b25_citation_dedup.test.cjs
// The page's inline <script> is run as-is in a Node vm with a permissive DOM stub, so these tests exercise the
// shipped code (the real Run-button handler and the real dedup()), not a copy of it. No browser is needed.
// Requirements:
//  (b) a title-similarity threshold typed as 0 is honoured (not silently replaced by the 0.85 default);
//      an empty or non-numeric field still falls back to 0.85.
//  (d) two records whose titles are empty are never matched on title similarity (empty vs empty is not "identical").
//  (e) a comma-separated author list ("INGRAM O, PELL V") yields the first author's surname ("ingram"), not
//      "ingram o", so the "Require first-author surname" rule does not miss duplicates; "Smith, John" still gives
//      "smith".
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");

const HTML = fs.readFileSync(path.resolve(__dirname, "..", "citation-dedup", "index.html"), "utf8");

function inlineScript() {
  const m = HTML.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(m, "inline <script> not found in citation-dedup/index.html");
  return m[1];
}

// A permissive element stub: any unknown property is a no-op function or a nested stub.
function makeElement(id) {
  const listeners = {};
  const target = {
    id, value: "", textContent: "", innerHTML: "", style: {}, children: [],
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    click() { (listeners.click || []).forEach(fn => fn({})); },
    appendChild(c) { this.children.push(c); return c; },
    setAttribute() {}, remove() {}, querySelector() { return makeElement(); }, querySelectorAll() { return []; },
    classList: { add() {}, remove() {}, toggle() {} },
  };
  return target;
}

function loadPage(values) {
  const els = new Map();
  const document = {
    getElementById(id) {
      if (!els.has(id)) {
        const e = makeElement(id);
        if (values && id in values) e.value = values[id];
        els.set(id, e);
      }
      return els.get(id);
    },
    createElement() { return makeElement(); },
    body: makeElement("body"),
    addEventListener() {},
  };
  const window = {};
  const ctx = vm.createContext({
    document, window, console, setTimeout, clearTimeout, URL: { createObjectURL() { return ""; }, revokeObjectURL() {} },
    Blob: function () {},
  });
  vm.runInContext(inlineScript(), ctx);
  return { ctx, els, window, run: () => vm.runInContext("LAST_STATE", ctx) };
}

// --- (b) threshold 0 ---------------------------------------------------------------------------------------------
const TWO_UNRELATED = [
  "R1,Effect of SGLT2 inhibitors in heart failure,Smith J,,,",
  "R2,Ethnographic review of museum curation practices,Smith J,,,",
].join("\n");

test("(b) a threshold typed as 0 is honoured by the Run button (everything title-matches)", () => {
  const p = loadPage({ input: TWO_UNRELATED, format: "csv", threshold: "0", "year-tol": "0", "req-author": "no" });
  p.els.get("btn-run").click();
  const { groups } = p.run();
  assert.strictEqual(groups.length, 1, "at threshold 0 any two titled records have similarity >= 0, so 1 cluster; got " + groups.length);
});

test("(b) control: an empty threshold field still uses the 0.85 default (unrelated titles stay apart)", () => {
  const p = loadPage({ input: TWO_UNRELATED, format: "csv", threshold: "", "year-tol": "0", "req-author": "no" });
  p.els.get("btn-run").click();
  assert.strictEqual(p.run().groups.length, 2);
});

test("(b) control: threshold 0.85 keeps unrelated titles apart", () => {
  const p = loadPage({ input: TWO_UNRELATED, format: "csv", threshold: "0.85", "year-tol": "0", "req-author": "no" });
  p.els.get("btn-run").click();
  assert.strictEqual(p.run().groups.length, 2);
});

// --- (d) empty titles ----------------------------------------------------------------------------------------------
test("(d) two records with no title, DOI or author are NOT merged", () => {
  const p = loadPage({});
  const groups = vm.runInContext("dedup", p.ctx)([
    { id: "a", title: "", authors: "", year: "", journal: "", doi: "" },
    { id: "b", title: "", authors: "", year: "", journal: "", doi: "" },
  ], 0.85, 0, "no");
  assert.strictEqual(groups.length, 2, "empty titles must not score as identical");
});

test("(d) a title made only of stopwords/punctuation counts as no title", () => {
  const p = loadPage({});
  const groups = vm.runInContext("dedup", p.ctx)([
    { id: "a", title: "The", authors: "Lee K", year: "2020", journal: "", doi: "" },
    { id: "b", title: "Of the", authors: "Lee K", year: "2020", journal: "", doi: "" },
  ], 0.85, 0, "yes");
  assert.strictEqual(groups.length, 2);
});

test("(d) controls: identical titles still merge; a shared DOI with missing titles still merges", () => {
  const p = loadPage({});
  const dedup = vm.runInContext("dedup", p.ctx);
  assert.strictEqual(dedup([
    { id: "a", title: "Cardiovascular outcomes with empagliflozin", authors: "Zannad F", year: "2020", doi: "" },
    { id: "b", title: "Cardiovascular outcomes with empagliflozin", authors: "Zannad F", year: "2020", doi: "" },
  ], 0.85, 0, "yes").length, 1);
  assert.strictEqual(dedup([
    { id: "a", title: "", authors: "", year: "", doi: "10.1/x" },
    { id: "b", title: "", authors: "", year: "", doi: "https://doi.org/10.1/X" },
  ], 0.85, 0, "no").length, 1);
});

// --- (e) comma-separated author lists -------------------------------------------------------------------------------
test("(e) 'INGRAM O, PELL V' gives surname 'ingram'", () => {
  const p = loadPage({});
  const s = vm.runInContext("firstAuthorSurname", p.ctx);
  assert.strictEqual(s("INGRAM O, PELL V"), "ingram");
  assert.strictEqual(s("Ingram O, Pell V, Smith J"), "ingram");
});

test("(e) duplicates written 'INGRAM O, PELL V' and 'Ingram O; Pell V' merge with surname matching on", () => {
  const p = loadPage({});
  const groups = vm.runInContext("dedup", p.ctx)([
    { id: "a", title: "Effect of drug X on outcome Y", authors: "INGRAM O, PELL V", year: "2019", doi: "" },
    { id: "b", title: "Effect of drug X on outcome Y", authors: "Ingram O; Pell V", year: "2019", doi: "" },
  ], 0.85, 0, "yes");
  assert.strictEqual(groups.length, 1);
});

test("(e) controls: 'Smith, John A' and 'Smith JA' and 'J Smith' all give 'smith'; different surnames still differ", () => {
  const p = loadPage({});
  const s = vm.runInContext("firstAuthorSurname", p.ctx);
  assert.strictEqual(s("Smith, John A; Doe, Jane"), "smith");
  assert.strictEqual(s("Smith JA; Doe A"), "smith");
  assert.strictEqual(s("J Smith & A Doe"), "smith");
  assert.strictEqual(s("Müller, K"), "müller");
  assert.notStrictEqual(s("Ingram O, Pell V"), s("Pell V, Ingram O"));
});

test("(e) compound surnames keep the whole surname: hyphenated and particle names before a comma", () => {
  const p = loadPage({});
  const s = vm.runInContext("firstAuthorSurname", p.ctx);
  // "Surname, Given": the surname is everything before the comma (as on main).
  assert.strictEqual(s("Smith-Jones, A"), "smith-jones");
  assert.strictEqual(s("van der Berg, J"), "van der berg");
  assert.strictEqual(s("De La Cruz, Maria"), "de la cruz");
  // Vancouver lists: trailing initials are dropped, the compound surname is kept.
  assert.strictEqual(s("Smith-Jones A, Pell V"), "smith-jones");
  assert.strictEqual(s("van der Berg J, Pell V"), "van der berg");
  assert.strictEqual(s("INGRAM OP, PELL V"), "ingram op");   // 2-letter group: main's reading (Codex @567e820a)
  assert.strictEqual(s("Li X, Wang Y"), "li");
  assert.strictEqual(s("Ng, A"), "ng");
  // A hyphenated surname must not collapse onto one of its parts.
  assert.notStrictEqual(s("Smith-Jones, A"), s("Smith, B"));
  assert.notStrictEqual(s("van der Berg, J"), s("Berg, J"));
});

test("(e) 'Smith-Jones, A' and 'Smith, B' with the same title stay apart when surname matching is on", () => {
  const p = loadPage({});
  const groups = vm.runInContext("dedup", p.ctx)([
    { id: "a", title: "Effect of drug X on outcome Y", authors: "Smith-Jones, A", year: "2019", doi: "" },
    { id: "b", title: "Effect of drug X on outcome Y", authors: "Smith, B", year: "2019", doi: "" },
  ], 0.85, 0, "yes");
  assert.strictEqual(groups.length, 2);
});

// Codex/agy review of #752: all-caps particle surnames end in a short word that looks like initials. Before a comma
// that is "Surname, Given" (main's reading) unless the next text is another Vancouver author, and then only ONE
// initials group is dropped.
test("(e) all-caps compound surnames are not truncated", () => {
  const p = loadPage({});
  const s = vm.runInContext("firstAuthorSurname", p.ctx);
  assert.strictEqual(s("VAN DER LEE, Jan"), "van der lee");
  assert.strictEqual(s("VAN DER HAM, Peter"), "van der ham");
  assert.strictEqual(s("DE VOS, J"), "de vos");
  assert.strictEqual(s("DE WIT, J"), "de wit");
  assert.strictEqual(s("DE LA PAZ, M"), "de la paz");
  assert.strictEqual(s("VAN DER POL, J"), "van der pol");
  assert.strictEqual(s("DEL RIO, A"), "del rio");
  assert.strictEqual(s("VAN DAM J, PELL V"), "van dam");
  assert.strictEqual(s("VAN DER LEE, Jan"), s("van der Lee, Jan"));
  assert.strictEqual(s("DE VOS, J"), s("De Vos, J"));
});

test("(e) 'VAN DER LEE, Jan' and 'VAN DER HAM, Peter' with the same title stay apart; case variants merge", () => {
  const p = loadPage({});
  const dedup = vm.runInContext("dedup", p.ctx);
  assert.strictEqual(dedup([
    { id: "R1", title: "Treatment outcomes", authors: "VAN DER LEE, Jan", year: "2020", doi: "" },
    { id: "R2", title: "Treatment outcomes", authors: "VAN DER HAM, Peter", year: "2020", doi: "" },
  ], 0.85, 0, "yes").length, 2);
  assert.strictEqual(dedup([
    { id: "R1", title: "Treatment outcomes", authors: "VAN DER LEE, Jan", year: "2020", doi: "" },
    { id: "R2", title: "Treatment outcomes", authors: "van der Lee, Jan", year: "2020", doi: "" },
  ], 0.85, 0, "yes").length, 1);
});

// Codex review of #752 @98e3399f: with ALL-CAPS given names too ("VAN DER LEE, JAN A") the text after the comma looks
// like a Vancouver author ("JAN A"), so the 3-capital last word "LEE" was dropped as initials: both "VAN DER LEE" and
// "VAN DER HAM" became "van der" and two different papers merged (R2 silently dropped). A surname is never cut down
// to particles alone.
test("(e) all-caps compound surname with all-caps given names keeps its last word", () => {
  const p = loadPage({});
  const s = vm.runInContext("firstAuthorSurname", p.ctx);
  assert.strictEqual(s("VAN DER LEE, JAN A"), "van der lee");
  assert.strictEqual(s("VAN DER HAM, PETER A"), "van der ham");
  assert.strictEqual(s("DE LA PAZ, MARIA J"), "de la paz");
  assert.strictEqual(s("VAN DER LEE J, PELL V"), "van der lee");   // plain Vancouver still drops the initials
  assert.strictEqual(s("INGRAM O, PELL V"), "ingram");
  const dedup = vm.runInContext("dedup", p.ctx);
  assert.strictEqual(dedup([
    { id: "R1", title: "Treatment outcomes", authors: "VAN DER LEE, JAN A", year: "2020", doi: "" },
    { id: "R2", title: "Treatment outcomes", authors: "VAN DER HAM, PETER A", year: "2020", doi: "" },
  ], 0.85, 0, "yes").length, 2);
});

// Codex review of #752 @cb1f6c23: in all-caps text a 3-letter last word ("GIL" in "GARCIA GIL, JOSE M") was dropped as
// initials, so "GARCIA GIL" and "GARCIA" merged and the cleaned CSV lost R2. Main kept the whole text before the comma.
test("(e) all-caps compound surname ending in a 3-letter word keeps it; case variants agree", () => {
  const p = loadPage({});
  const s = vm.runInContext("firstAuthorSurname", p.ctx);
  assert.strictEqual(s("GARCIA GIL, JOSE M"), "garcia gil");
  assert.strictEqual(s("GARCIA GIL, JOSE M"), s("Garcia Gil, Jose M"));
  assert.strictEqual(s("VAN DAM J, PELL V"), "van dam");          // one-letter Vancouver initials still dropped
  assert.strictEqual(s("INGRAM OA, PELL V"), "ingram oa");        // two-letter group keeps main's reading (Codex @567e820a)
  const dedup = vm.runInContext("dedup", p.ctx);
  assert.strictEqual(dedup([
    { id: "R1", title: "Treatment outcomes", authors: "GARCIA GIL, JOSE M", year: "2020", doi: "" },
    { id: "R2", title: "Treatment outcomes", authors: "GARCIA, ANA M", year: "2020", doi: "" },
  ], 0.85, 1, "yes").length, 2);
  assert.strictEqual(dedup([
    { id: "R1", title: "Treatment outcomes", authors: "GARCIA GIL, JOSE M", year: "2020", doi: "" },
    { id: "R2", title: "Treatment outcomes", authors: "Garcia Gil, Jose M", year: "2020", doi: "" },
  ], 0.85, 1, "yes").length, 1);
});

// Codex review of #752 @567e820a: in all-caps text a 2-letter last word ("SÁ" in "SILVA SÁ, JOSE M") was dropped as
// initials, so "SILVA SÁ" and "SILVA" merged and the cleaned CSV lost R2, and "SILVA SÁ" no longer matched
// "Silva Sá". Main kept the whole text before the comma. Only a one-letter or dotted initials group is dropped now,
// whatever the letter case, so a 2-3 letter group keeps main's reading in every case variant.
test("(e) a 2-letter last surname word is kept in any letter case; only 1-letter or dotted initials are dropped", () => {
  const p = loadPage({});
  const s = vm.runInContext("firstAuthorSurname", p.ctx);
  assert.strictEqual(s("SILVA SÁ, JOSE M"), "silva sá");
  assert.strictEqual(s("SILVA SÁ, JOSE M"), s("Silva Sá, Jose M"));
  // All-caps "OP" may be a surname word, so it is kept; mixed-case "OP" can only be initials (Claude API review @af73a526).
  // The two case variants therefore differ for 2-3 letter groups; "Ingram OP, Pell V" now agrees with "Ingram OP; Pell V".
  assert.strictEqual(s("INGRAM OP, PELL V"), "ingram op");
  assert.strictEqual(s("Ingram OP, Pell V"), s("Ingram OP; Pell V"));
  assert.strictEqual(s("INGRAM O, PELL V"), "ingram");
  assert.strictEqual(s("Ingram O.P., Pell V"), "ingram");
  const dedup = vm.runInContext("dedup", p.ctx);
  assert.strictEqual(dedup([
    { id: "R1", title: "Treatment outcomes", authors: "SILVA SÁ, JOSE M", year: "2020", doi: "" },
    { id: "R2", title: "Treatment outcomes", authors: "SILVA, ANA M", year: "2020", doi: "" },
  ], 0.85, 1, "yes").length, 2);
  assert.strictEqual(dedup([
    { id: "R1", title: "Treatment outcomes", authors: "SILVA SÁ, JOSE M", year: "2020", doi: "" },
    { id: "R2", title: "Treatment outcomes", authors: "Silva Sá, Jose M", year: "2020", doi: "" },
  ], 0.85, 1, "yes").length, 1);
});

// Claude API review of #752 @af73a526: in mixed-case text a 2-3 capital group is always initials ("McMurray JJV",
// "Smith JA"), because a surname word there has lower-case letters ("Gil", "Sá"). Only all-caps text is ambiguous.
// One-letter or dotted initials after a particle-only surname ("Le T", "Du X") are initials too.
test("(e) mixed-case Vancouver initials of 2-3 letters are dropped; 'Le T' and 'Du X' give 'le' and 'du'", () => {
  const p = loadPage({});
  const s = vm.runInContext("firstAuthorSurname", p.ctx);
  assert.strictEqual(s("McMurray JJV, Solomon SD"), "mcmurray");
  assert.strictEqual(s("Smith JA, Doe B"), "smith");
  assert.strictEqual(s("Le T, Nguyen V"), "le");
  assert.strictEqual(s("Du X, Wang Y"), "du");
  // controls: all-caps stays ambiguous; mixed-case surname words are kept; particle-only surnames are never cut
  assert.strictEqual(s("INGRAM OA, PELL V"), "ingram oa");
  assert.strictEqual(s("Garcia Gil, Jose M"), "garcia gil");
  assert.strictEqual(s("Van Der LEE, Jan A"), "van der lee");
  assert.strictEqual(s("VAN DER LEE, JAN A"), "van der lee");
  const dedup = vm.runInContext("dedup", p.ctx);
  const R = (id, a) => ({ id, title: "Effect of drug X on outcome Y", authors: a, year: "2019", doi: "" });
  assert.strictEqual(dedup([R("a", "McMurray JJV, Solomon SD"), R("b", "McMurray JJV; Solomon SD")], 0.85, 0, "yes").length, 1);
  assert.strictEqual(dedup([R("a", "Le T, Nguyen V"), R("b", "Le T; Nguyen V")], 0.85, 0, "yes").length, 1);
});

// Codex review of #752 @0f9b9721: a lowercase particle ("da") made "da SILVA SÁ" count as mixed-case text, so the
// all-caps surname word "SÁ" was dropped as 2-3 capital initials. "da SILVA SÁ, JOSE M" and "da SILVA, ANA M" then
// both gave "da silva", merged, and the cleaned CSV lost R2; main kept them apart. Mixed case must come from the
// surname words themselves, not from a particle, so this keeps main's reading.
test("(e) a lowercase particle does not make an all-caps surname word into initials ('da SILVA SÁ')", () => {
  const p = loadPage({});
  const s = vm.runInContext("firstAuthorSurname", p.ctx);
  assert.strictEqual(s("da SILVA SÁ, JOSE M"), "da silva sá");
  assert.strictEqual(s("da SILVA SÁ, JOSE M"), s("Da Silva Sá, Jose M"));
  assert.strictEqual(s("van der BERG JA, PELL V"), "van der berg ja");
  // controls: mixed-case surname words still mark 2-3 capitals as initials, with or without a particle
  assert.strictEqual(s("McMurray JJV, Solomon SD"), "mcmurray");
  assert.strictEqual(s("de Smith JA, Doe B"), "de smith");
  assert.strictEqual(s("Le T, Nguyen V"), "le");
  const run = (r2) => {
    const pg = loadPage({
      input: "id,title,authors,year,journal,doi\nR1,Treatment outcomes,\"da SILVA SÁ, JOSE M\",2020,,\n" +
        "R2,Treatment outcomes,\"" + r2 + "\",2020,,\n",
      format: "csv", threshold: "0.85", "year-tol": "1", "req-author": "yes",
    });
    pg.els.get("btn-run").click();
    return pg.run().groups.length;
  };
  assert.strictEqual(run("da SILVA, ANA M"), 2, "different surnames must stay apart (main keeps R2)");
  assert.strictEqual(run("Da Silva Sá, Jose M"), 1, "case variants of one surname must merge (as on main)");
});
