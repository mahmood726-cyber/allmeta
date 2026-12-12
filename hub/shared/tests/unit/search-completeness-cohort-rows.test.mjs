// search-completeness: how the page reads the registry cohort. AACT study_references and most spreadsheets give one row
// per trial-publication pair, often tab-separated; the page kept only the last PMID of a trial, read a tab-separated line
// as one trial with no publication, and counted a header line as a trial.
import test from "node:test";
import assert from "node:assert/strict";
import { loadPage, text } from "./helpers/page-vm.mjs";

function assess(cohort, hits, ghosts = "") {
  const p = loadPage("search-completeness/index.html", { shared: ["shared/search-completeness-v1.js"], pick: (s) => /AlmSearchCompleteness\.assess/.test(s) });
  p.el("f-cohort").value = cohort; p.el("f-hits").value = hits; p.el("f-ghosts").value = ghosts;
  return p.ctx.__almSearchCompleteness.run();
}
const cats = (r) => Object.fromEntries(r.perTrial.map((t) => [t.nct, t.category]));

test("one row per trial-publication pair: every PMID of a trial counts", () => {
  const r = assess("NCT00000001, 11111111\nNCT00000001, 22222222\nNCT00000002, 33333333", "11111111");
  assert.equal(r.n, 2); assert.equal(r.found, 1);
  assert.deepEqual(cats(r), { NCT00000001: "found", NCT00000002: "published-not-found" });
  assert.equal(r.perTrial[0].linkedPmids, 2);
});

test("tab- or space-separated lines are read like comma-separated ones", () => {
  for (const sep of ["\t", " ", "; "]) {
    const r = assess(`NCT00000001${sep}11111111\nNCT00000002${sep}33333333`, "11111111 99999999");
    assert.deepEqual(cats(r), { NCT00000001: "found", NCT00000002: "published-not-found" }, JSON.stringify(sep));
    assert.equal(r.linkageRate, 1);
  }
});

test("a header line is not a trial", () => {
  const r = assess("nct_id,pmid\nNCT00000001,11111111\nNCT00000002,", "11111111");
  assert.equal(r.n, 2); assert.equal(r.found, 1); assert.equal(r.sensitivity, 0.5);
});

test("a ghost NCT matches the cohort whatever its letter case", () => {
  const r = assess("NCT00000001,11111111\nnct00000002", "11111111", "NCT00000002");
  assert.deepEqual(cats(r), { NCT00000001: "found", NCT00000002: "ghost" });
});

test("a blank spreadsheet row (only commas) is skipped, as on main, not a crash", () => {
  const r = assess("NCT00000001,11111111\n,\nNCT00000002,22222222\n,,", "11111111");
  assert.equal(r.n, 2); assert.equal(r.found, 1); assert.equal(r.sensitivity, 0.5); assert.equal(r.linkageRate, 1);
});

// A registry prefix written apart from its number ("ISRCTN 12345678") left a first field with no digit, so the row
// was skipped as a header and the denominator shrank without a word.
function page(cohort, hits, ghosts = "") {
  const p = loadPage("search-completeness/index.html", { shared: ["shared/search-completeness-v1.js"], pick: (s) => /AlmSearchCompleteness\.assess/.test(s) });
  p.el("f-cohort").value = cohort; p.el("f-hits").value = hits; p.el("f-ghosts").value = ghosts;
  const r = p.ctx.__almSearchCompleteness.run();
  return { r, shown: text(p.el("result").innerHTML) };
}

test("a trial id written with a space is one trial, and its number is not a PMID", () => {
  const r = assess("ISRCTN 12345678, 11111111\nNCT00000002, 33333333", "11111111");
  assert.equal(r.n, 2); assert.equal(r.found, 1);
  assert.deepEqual(cats(r), { ISRCTN12345678: "found", NCT00000002: "published-not-found" });
  assert.equal(r.perTrial[0].linkedPmids, 1);
  for (const [row, id] of [["NCT 01234567 11111111", "NCT01234567"], ["nct 01234567\t11111111", "NCT01234567"],
    ["ISRCTN  12345678;11111111", "ISRCTN12345678"], ["ISRCTN: 12345678, 11111111", "ISRCTN12345678"],
    ["EudraCT 2019-001234-56, 11111111", "EudraCT2019-001234-56"], ["ACTRN 12605000123456 11111111", "ACTRN12605000123456"]]) {
    const q = assess(row + "\nNCT00000002, 33333333", "11111111");
    assert.deepEqual(cats(q), { [id]: "found", NCT00000002: "published-not-found" }, row);
    assert.equal(q.perTrial[0].linkedPmids, 1, row);
  }
});

test("a spaced id with no PMID is an unlinked trial; with and without the space it is the same trial", () => {
  const r = assess("ISRCTN 12345678\nNCT 01234567\nEudraCT 2019-001234-56\nNCT00000002, 33333333", "33333333", "NCT01234567");
  assert.deepEqual(cats(r), { ISRCTN12345678: "no-link", NCT01234567: "ghost", "EudraCT2019-001234-56": "no-link", NCT00000002: "found" });
  const q = assess("ISRCTN 12345678, 11111111\nISRCTN12345678, 22222222", "22222222");
  assert.equal(q.n, 1); assert.equal(q.found, 1); assert.equal(q.perTrial[0].linkedPmids, 2);
});

test("a first field with no digit followed by numbers is kept as a trial, with a warning on the page", () => {
  const { r, shown } = page("NCT00000001, 11111111\nSmith 2020, 22222222\nNCT00000003, 33333333", "11111111");
  assert.equal(r.n, 3);
  assert.equal(cats(r)["Smith 2020"], "published-not-found");
  assert.match(shown, /Line 2/);
  assert.match(shown, /Smith/);
});

test("a later line with no number at all is skipped and the page says so; a header line is skipped quietly", () => {
  const { r, shown } = page("nct_id,pmid\nNCT00000001,11111111\nwithdrawn\nNCT00000002,", "11111111");
  assert.equal(r.n, 2);
  assert.match(shown, /Line 3/);
  assert.match(shown, /withdrawn/);
  for (const head of ["nct_id,pmid", "NCT ID\tPMID", "nct_id pmid1 pmid2", "ISRCTN number, PMID"]) {
    const h = page(head + "\nNCT00000001,11111111\nNCT00000002,", "11111111");
    assert.equal(h.r.n, 2, head);
    assert.doesNotMatch(h.shown, /Line \d/, head);
  }
});

// A label is the whole first comma/semicolon/tab field, as on main: cutting it at its first space pooled "Smith 2020"
// and "Smith 2021" into one trial "Smith", and read the digits of the rest of the label as PMIDs.
test("two labels that share a first word are two trials, and a label's own digits are not PMIDs", () => {
  const { r, shown } = page("Smith 2020, 11111111\nSmith 2021, 22222222\nNCT00000003, 33333333", "11111111");
  assert.equal(r.n, 3); assert.equal(r.found, 1);
  assert.deepEqual(cats(r), { "Smith 2020": "found", "Smith 2021": "published-not-found", NCT00000003: "published-not-found" });
  assert.match(shown, /Line 1/); assert.match(shown, /Line 2/); assert.doesNotMatch(shown, /Line 3/);
  // a registry prefix the page does not know: one trial per row, and "501234" is part of the id, not a PMID
  const q = assess("XYZ 2023-501234-12-00, 11111111\nXYZ 2023-505678-34-00; 22222222\nNCT00000003, 33333333", "11111111");
  assert.deepEqual(cats(q), { "XYZ 2023-501234-12-00": "found", "XYZ 2023-505678-34-00": "published-not-found", NCT00000003: "published-not-found" });
  assert.equal(q.perTrial.map((t) => t.linkedPmids).join(), "1,1,1");
  // only spaces on the line: the PMIDs are the numbers at its end
  const s = assess("Smith 2020 22222222 44444444\nSmith 2021 33333333", "33333333");
  assert.deepEqual(cats(s), { "Smith 2020": "published-not-found", "Smith 2021": "found" });
  assert.equal(s.perTrial.map((t) => t.linkedPmids).join(), "2,1");
});

test("a CTIS (EU) trial number written after its prefix is one trial id", () => {
  const r = assess("CTIS 2023-501234-12-00, 11111111\nCTIS 2023-505678-34-00, 22222222\nNCT00000003, 33333333", "11111111");
  assert.equal(r.n, 3); assert.equal(r.found, 1);
  assert.deepEqual(cats(r), { "CTIS2023-501234-12-00": "found", "CTIS2023-505678-34-00": "published-not-found", NCT00000003: "published-not-found" });
  assert.equal(r.perTrial.map((t) => t.linkedPmids).join(), "1,1,1");
});

test("a registry prefix and its number in two tab-separated columns are one trial id", () => {
  const { r, shown } = page("ISRCTN\t12345678\t11111111\nISRCTN\t87654321\t22222222\nNCT00000002\t33333333", "22222222");
  assert.equal(r.n, 3); assert.equal(r.found, 1);
  assert.deepEqual(cats(r), { ISRCTN12345678: "published-not-found", ISRCTN87654321: "found", NCT00000002: "published-not-found" });
  assert.equal(r.perTrial.map((t) => t.linkedPmids).join(), "1,1,1");
  assert.doesNotMatch(shown, /Line \d/);
});

test("a row with a PMID but a blank trial id is skipped with a note; a row of separators only stays quiet", () => {
  const { r, shown } = page("NCT00000001, 11111111\n, 22222222\nNCT00000002, 33333333\n,,", "22222222");
  assert.equal(r.n, 2); assert.equal(r.found, 0);
  assert.match(shown, /Line 2/);
  assert.match(shown, /22222222/);
  assert.doesNotMatch(shown, /Line 4/);
});
