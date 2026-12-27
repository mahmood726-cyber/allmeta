// Screen import of the files the main databases actually export. On main, a Web of Science
// export (tab-delimited or plain text) came in as one garbage record, an RIS file that carries
// the title under both T1 and TI doubled every title (so cross-database duplicates were
// missed), and PubMed's CSV kept all authors as one string.
import { test, expect } from "@playwright/test";

async function hook(page) {
  await page.goto("/screen/index.html");
  await page.waitForFunction(() => !!window.__almScreenpro);
}
const pick = r => ({ title: r.title, authors: r.authors, year: r.year, journal: r.journal, doi: r.doi, pmid: r.pmid, abstract: r.abstract });

test("Web of Science tab-delimited export (savedrecs.txt)", async ({ page }) => {
  await hook(page);
  const out = await page.evaluate(() => window.__almScreenpro.parse(
    "﻿PT\tAU\tTI\tSO\tDE\tAB\tPY\tDI\tPM\tUT\r\n" +
    "J\tMcMurray, JJV; Solomon, SD\tDapagliflozin in Patients with Heart Failure\tNEW ENGLAND JOURNAL OF MEDICINE\tSGLT2; heart failure\tBackground, with a comma.\t2019\t10.1056/NEJMoa1911303\t31535829\tWOS:000497046400002\r\n" +
    "J\tPacker, M\tCardiovascular and Renal Outcomes with Empagliflozin\tNEW ENGLAND JOURNAL OF MEDICINE\t\tAbstract two\t2020\t10.1056/NEJMoa2022190\t32865377\tWOS:000577137400004\r\n",
    "savedrecs.txt"));
  expect(out.length).toBe(2);
  expect(pick(out[0])).toEqual({ title: "Dapagliflozin in Patients with Heart Failure", authors: ["McMurray, JJV", "Solomon, SD"], year: "2019",
    journal: "NEW ENGLAND JOURNAL OF MEDICINE", doi: "10.1056/NEJMoa1911303", pmid: "31535829", abstract: "Background, with a comma." });
  expect(out[1].title).toBe("Cardiovascular and Renal Outcomes with Empagliflozin");
});

test("Web of Science plain-text export", async ({ page }) => {
  await hook(page);
  const out = await page.evaluate(() => window.__almScreenpro.parse(
    "FN Clarivate Analytics Web of Science\nVR 1.0\n" +
    "PT J\nAU McMurray, JJV\n   Solomon, SD\nTI Dapagliflozin in Patients with Heart Failure and Reduced\n   Ejection Fraction\nSO NEW ENGLAND JOURNAL OF MEDICINE\n" +
    "DE SGLT2; heart\n   failure\nAB Background text.\nPY 2019\nDI 10.1056/NEJMoa1911303\nPM 31535829\nUT WOS:000497046400002\nER\n\n" +
    "PT J\nAU Packer, M\nTI Empagliflozin in heart failure\nPY 2020\nER\n\nEF\n", "savedrecs.txt"));
  expect(out.length).toBe(2);
  expect(pick(out[0])).toEqual({ title: "Dapagliflozin in Patients with Heart Failure and Reduced Ejection Fraction", authors: ["McMurray, JJV", "Solomon, SD"],
    year: "2019", journal: "NEW ENGLAND JOURNAL OF MEDICINE", doi: "10.1056/NEJMoa1911303", pmid: "31535829", abstract: "Background text." });
  expect(out[1].authors).toEqual(["Packer, M"]);
});

test("RIS with the title under both T1 and TI and the abstract under AB and N2", async ({ page }) => {
  await hook(page);
  const out = await page.evaluate(() => window.__almScreenpro.parse(
    "TY  - JOUR\r\nT1  - Dapagliflozin in heart failure\r\nTI  - Dapagliflozin in heart failure\r\nAU  - McMurray, J\r\nPY  - 2019\r\n" +
    "AB  - Abstract here\r\nN2  - Abstract here\r\nER  - \r\n" +
    "TY  - JOUR\r\nTI  - A title split over\r\nTI  - two TI lines\r\nAB  - Wrapped abstract\r\n  continues here\r\nER  - \r\n", "x.ris"));
  expect(out.map(r => [r.title, r.abstract])).toEqual([
    ["Dapagliflozin in heart failure", "Abstract here"],
    ["A title split over two TI lines", "Wrapped abstract continues here"],
  ]);
});

test("PubMed CSV: authors split; Scopus CSV: journal and PubMed ID kept", async ({ page }) => {
  await hook(page);
  const out = await page.evaluate(() => ({
    pubmed: window.__almScreenpro.parse(
      "PMID,Title,Authors,Citation,First Author,Journal/Book,Publication Year,Create Date,PMCID,NIHMS ID,DOI\r\n" +
      '31535829,Dapagliflozin in Heart Failure.,"McMurray JJV, Solomon SD, Inzucchi SE; DAPA-HF Trial Committees and Investigators.",N Engl J Med. 2019,McMurray JJV,N Engl J Med,2019,2019/09/20,,,10.1056/NEJMoa1911303\r\n', "csv-x.csv"),
    scopus: window.__almScreenpro.parse(
      '﻿"Authors","Title","Year","Source title","DOI","Abstract","PubMed ID"\r\n' +
      '"McMurray J.J.V.; Solomon S.D.","Dapagliflozin in heart failure","2019","New England Journal of Medicine","10.1056/NEJMoa1911303","Background","31535829"\r\n', "scopus.csv"),
    rayyan: window.__almScreenpro.parse(
      "key,title,authors,journal,year,abstract,doi\r\nr1,A trial,\"McMurray, J and Solomon, S\",N Engl J Med,2019,Text,10.1/x\r\n", "rayyan.csv"),
  }));
  expect(out.pubmed[0].authors).toEqual(["McMurray JJV", "Solomon SD", "Inzucchi SE", "DAPA-HF Trial Committees and Investigators"]);
  expect(out.pubmed[0].journal).toBe("N Engl J Med");
  expect([out.scopus[0].journal, out.scopus[0].pmid]).toEqual(["New England Journal of Medicine", "31535829"]);
  expect(out.scopus[0].authors).toEqual(["McMurray J.J.V.", "Solomon S.D."]);
  expect(out.rayyan[0].authors).toEqual(["McMurray, J", "Solomon, S"]);   // control: unchanged
});

test("control: a comma CSV with a tab inside a title is still read as CSV", async ({ page }) => {
  await hook(page);
  const out = await page.evaluate(() => window.__almScreenpro.parse("id,title,abstract,year\r\n1,Plain\ttitle,Some abstract,2019\r\n", "x.csv"));
  expect(out.map(r => [r.title.replace(/\s+/g, " "), r.year])).toEqual([["Plain title", "2019"]]);
});

// Real exports carry more columns than the fixtures above: Scopus ends with "Source" (always
// "Scopus") and "EID"; Web of Science has "ID" (Keywords Plus) before "UT" (the accession number).
test("Scopus CSV with its Source and EID columns: journal is the Source title", async ({ page }) => {
  await hook(page);
  const out = await page.evaluate(() => window.__almScreenpro.parse(
    '﻿"Authors","Title","Year","Source title","DOI","Abstract","PubMed ID","Document Type","Source","EID"\r\n' +
    '"McMurray J.J.V.; Solomon S.D.","Dapagliflozin in heart failure","2019","New England Journal of Medicine","10.1056/NEJMoa1911303","Background","31535829","Article","Scopus","2-s2.0-85072628224"\r\n', "scopus.csv"));
  expect([out[0].journal, out[0].pmid]).toEqual(["New England Journal of Medicine", "31535829"]);
});

test("Web of Science tab-delimited with Keywords Plus (ID): the record id is the UT", async ({ page }) => {
  await hook(page);
  const out = await page.evaluate(() => window.__almScreenpro.parse(
    "PT\tAU\tTI\tSO\tDE\tID\tAB\tPY\tDI\tPM\tUT\r\n" +
    "J\tMcMurray, JJV\tDapagliflozin in Patients with Heart Failure\tNEW ENGLAND JOURNAL OF MEDICINE\tSGLT2\tHEART-FAILURE; MORTALITY\tBackground.\t2019\t10.1056/NEJMoa1911303\t31535829\tWOS:000497046400002\r\n",
    "savedrecs.txt"));
  expect(out[0].id).toBe("WOS:000497046400002");
  expect(out[0].journal).toBe("NEW ENGLAND JOURNAL OF MEDICINE");
});

// Follow-up: a quoted tab-delimited cell may hold line breaks (Excel "Text (Tab delimited)" with a
// multi-line abstract). Splitting lines first made two phantom records out of one.
test("tab-delimited file with a quoted multi-line abstract is one record", async ({ page }) => {
  await hook(page);
  const out = await page.evaluate(() => window.__almScreenpro.parse(
    "Title\tAbstract\tYear\r\nA trial\t\"Background.\r\nMethods: randomized \"\"blinded\"\" trial.\"\t2020\r\nB trial\tPlain\t2021\r\n", "screening.txt"));
  expect(out.length).toBe(2);
  expect(out[0].title).toBe("A trial");
  expect(out[0].year).toBe("2020");
  expect(out[0].abstract.replace(/\s+/g, " ")).toBe('Background. Methods: randomized "blinded" trial.');
  expect(out[1].title).toBe("B trial");
});

// Fourth round: an unclosed quote must not turn valid multi-line records into extra studies. The import
// is refused with a message naming the line (as main refused it), so nothing half-read is added.
test("tab-delimited file with an unclosed quote is refused, naming the line", async ({ page }) => {
  await hook(page);
  const err = await page.evaluate(() => { try { window.__almScreenpro.parse(
    "Title\tAbstract\tYear\r\nA trial\t\"Background.\r\nMethods: randomized trial.\"\t2020\r\nB trial\t\"Incomplete abstract\r\n", "screening.txt"); return null; }
    catch (e) { return e.message; } });
  expect(err).toMatch(/quote/i);
  expect(err).toMatch(/line 4/);
});

test("two-column tab-delimited file is read", async ({ page }) => {
  await hook(page);
  const out = await page.evaluate(() => window.__almScreenpro.parse("Title\tAbstract\nA trial\tRandomized study\n", "two.txt"));
  expect(out.map(r => [r.title, r.abstract])).toEqual([["A trial", "Randomized study"]]);
});

// Fifth round. (1) A quote that "closes" with text after it is not a quoted cell: read that cell as
// written up to the line end (as main read lines), so a lost closing quote cannot merge two records.
// The same rule reads an unquoted title that starts with a quoted word. (2) A Web of Science file that
// stops inside a record (no ER) is refused, not imported short.
// Sixth round: a lost closing quote on a multi-line cell cannot be repaired safely (the continuation
// lines would become studies), so the import is refused, naming the line, as main refused it. A cell
// on one line that starts with a quoted word is still read as written.
test("a TSV cell whose closing quote is lost is refused, not split into studies", async ({ page }) => {
  await hook(page);
  const parseErr = text => page.evaluate(t => { try { window.__almScreenpro.parse(t, "screening.txt"); return null; }
    catch (e) { return e.message; } }, text);
  let err = await parseErr("Title\tAbstract\tYear\nA trial\t\"Background.\nB trial\t\"Other abstract.\"\t2021\n");
  expect(err).toMatch(/quote/i);
  expect(err).toMatch(/line 2/);
  err = await parseErr("Title\tAbstract\tYear\nA trial\t\"Background.\nMethods: randomized trial.\nB trial\t\"Other abstract.\"\t2021\n");
  expect(err).toMatch(/line 2/);
  const out = await page.evaluate(() => window.__almScreenpro.parse(
    "Title\tAbstract\tYear\n\"Choosing Wisely\" in primary care\tPlain\t2022\nB trial\t\"Other abstract.\"\t2021\n", "screening.txt"));
  expect(out.map(r => [r.title, r.year])).toEqual([['"Choosing Wisely" in primary care', "2022"], ["B trial", "2021"]]);
});

test("a Web of Science file cut off before its first ER is refused", async ({ page }) => {
  await hook(page);
  const err = await page.evaluate(() => { try { window.__almScreenpro.parse(
    "FN Clarivate Analytics Web of Science\nVR 1.0\nPT J\nAU Smith, AB\n   Jones, CD\nTI A trial\nPY 2020\n", "savedrecs.txt"); return null; }
    catch (e) { return e.message; } });
  expect(err).toMatch(/line 3/);
});

test("a truncated Web of Science file is refused", async ({ page }) => {
  await hook(page);
  const err = await page.evaluate(() => { try { window.__almScreenpro.parse(
    "FN Clarivate Analytics Web of Science\nVR 1.0\nPT J\nTI A trial\nPY 2020\nER\nPT J\nTI B trial\nPY 2021\n", "savedrecs.txt"); return null; }
    catch (e) { return e.message; } });
  expect(err).toMatch(/line 7/);
});
