// Getting data into Analyse my data: Excel workbooks (shared/xlsx-read.js), columns matched by the reader, chosen rows, and
// tables with one row per comparison of a network (shared/analyse-my-data.js, shared/analysis-plan-network.js).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url), X = require("../../../../shared/xlsx-read.js"), A = require("../../../../shared/analyse-my-data.js"), P = require("../../../../shared/analysis-plan.js"), B = require("../../../../shared/repro-bundle.js");
const N = require("../../../../shared/analysis-plan-network.js"), W = require("../../../../shared/what-changed.js");
const known = (t) => !!A.detect(A.parseTable(t)).type, look = (t) => { const T = A.parseTable(t); return { T, d: A.detect(T) }; };
const book = readFileSync(new URL("../fixtures/extraction-sheet.xlsx", import.meta.url));
const HR = "Trial,treat1,treat2,HR,lower,upper\nT1,A,C,0.75,0.60,0.94\nT2,A,C,0.82,0.66,1.02\nT3,B,C,0.68,0.50,0.92\nT4,A,B,1.10,0.85,1.42\n";

test("a workbook with a title, merged headings, years and percentages is read as Excel shows it", async () => {
  const w = await X.open(book); assert.deepEqual(w.sheets.map((s) => s.name), ["Read me", "Extraction", "Hedges"]);
  const t = X.table(w.sheets[1], known); assert.ok(t.recognised);
  assert.equal(t.text.split("\n")[0], "Study\tPublished\tIntervention events\tIntervention total\tControl events\tControl total\tOutcome\tRisk of bias");
  assert.equal(t.text.split("\n")[1], "Müller & Co, 2001\t2001\t12\t120\t20\t118\tDeath\tLow"); assert.match(t.text, /Ng <2008>/);
  assert.match(t.notes.join(" "), /rows 3 and 4 of the sheet were joined/); assert.match(t.notes.join(" "), /1 row is hidden/);
  const { T, d } = look(t.text); assert.equal(d.type, "binary"); assert.equal(A.toEffects(T, d, {}).studies.length, 10); assert.ok(A.validate(T, d).some((f) => f.code === "SEVERAL_OUTCOMES"));
  const h = X.table(w.sheets[2], known); assert.match(h.text, /^A 2001\t0\.3\t0\.12\t15%$/m); assert.match(h.text, /22\.5%/); assert.equal(look(h.text).d.type, "effect-se");
  assert.equal(X.table(w.sheets[0], known).recognised, false);
});

test("files that are not workbooks are refused with what to do", async () => {
  await assert.rejects(X.open(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0])), /save it as \.xlsx/i); await assert.rejects(X.open(new TextEncoder().encode("study,yi")), /not an Excel workbook/);
  await assert.rejects(X.open(book.subarray(0, book.length - 400)), /damaged/); await assert.rejects(X.open(B.zipStore({ "a.txt": "x" })), /not an Excel workbook/);
});

test("cells of every kind", async () => {
  const x = '<x:worksheet xmlns:x="m"><x:sheetData><x:row r="2"><x:c r="A2" t="inlineStr"><x:is><x:r><x:t>Stu</x:t></x:r><x:r><x:t>dy</x:t></x:r></x:is></x:c><x:c r="C2" t="str"><x:f>1&gt;0</x:f><x:v>y&amp;i</x:v></x:c></x:row><x:row><x:c><x:v>1E-3</x:v></x:c><x:c t="b"><x:v>1</x:v></x:c><x:c t="e"><x:v>#N/A</x:v></x:c><x:c t="s"><x:v>1</x:v></x:c></x:row></x:sheetData></x:worksheet>';
  const w = await X.open(B.zipStore({ "_rels/.rels": '<Relationships><Relationship Id="r1" Type="http://x/officeDocument" Target="xl/workbook.xml"/></Relationships>', "xl/workbook.xml": '<workbook xmlns:r="r"><sheets><sheet name="A &amp; B" sheetId="1" r:id="q"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="q" Type="http://x/worksheet" Target="/xl/s.xml"/><Relationship Id="z" Type="http://x/sharedStrings" Target="st.xml"/></Relationships>', "xl/st.xml": "<sst><si><t>no</t></si><si><t>東京</t><rPh sb=\"0\" eb=\"2\"><t>トウキョウ</t></rPh></si></sst>", "xl/s.xml": x }));
  assert.equal(w.sheets[0].name, "A & B"); assert.deepEqual(w.sheets[0].rows, [[], ["Study", "", "y&i"], ["0.001", "TRUE", "NA", "東京"]]);
});

test("text files in the encodings Excel writes", () => {
  assert.equal(X.decode(new Uint8Array([0x4d, 0xfc])), "Mü"); assert.equal(X.decode(new TextEncoder().encode("Mü")), "Mü"); assert.equal(X.decode(new Uint8Array([255, 254, 0x4d, 0, 0xfc, 0])), "Mü");
});

test("the reader's matching of columns is kept in the text and used everywhere", () => {
  const raw = 'Paper;"Size ""g""";Error;Outcome\nA;0,2;0,1;pain\nB;0,3;0,2;pain\nC;0,9;0,1;sleep\nD;0,1;0,1;Pain\n';
  assert.equal(look(raw).d.type, null);
  const t = A.withReading(raw, { columns: { kind: "effect", label: "Paper", est: 'Size "g"', se: 2, scale: "difference" }, rows: [{ column: "Outcome", value: "pain" }] });
  assert.match(t, /^# columns: kind="effect" label="Paper" est="Size \\"g\\"" se=3 scale="difference"\n# rows: "Outcome"="pain"\n/);
  assert.deepEqual(A.readingOf(t), { columns: { kind: "effect", label: "Paper", est: 'Size "g"', se: 2, scale: "difference" }, rows: [{ column: "Outcome", value: "pain" }], any: true });
  const { T, d } = look(t); assert.equal(d.type, "effect-se"); assert.deepEqual(A.toEffects(T, d, {}).studies.map((s) => [s.label, s.yi]), [["A", 0.2], ["B", 0.3], ["D", 0.1]]);
  assert.match(T.notes.join(" "), /3 of 4/); assert.match(P.protocolText(P.propose(P.design(T, d)), T, d)[0], /Only the rows of the table with Outcome = pain/);
  assert.equal(A.withReading(t, null), raw); assert.equal(W.compare(t, t.replace("0,3", "0,4"), {}).changes.length, 1);
  assert.equal(A.readingOf("# columns: these are my columns\nstudy,yi,se\nA,1,1"), null);
});

test("a wrong or unfinished matching is refused, not guessed", () => {
  const raw = "a,b,c\nA,1,2\nB,2,3\n", t = (c, rows) => look(A.withReading(raw, { columns: c, rows: rows || [] })).d;
  assert.match(t({ kind: "effect", est: "b" }).reasons[0], /Still to match: standard error, or variance/); assert.match(t({ kind: "effect", est: "zz", se: "c" }).reasons[0], /no "zz"/); assert.match(t({ kind: "spells", est: "b" }).reasons[0], /not one this page knows/);
  assert.equal(t({}, [{ column: "a", value: "Q" }]).type, null); assert.equal(t({}, [{ column: "zz", value: "Q" }]).type, null);
});

test("the scale of a matched effect: ratios are logged, logs and differences are not", () => {
  const y = (scale) => { const { T, d } = look(A.withReading("s,x,e\nA,2,0.1\nB,3,0.1\n", { columns: { kind: "effect", label: "s", est: "x", se: "e", scale }, rows: [] })), f = A.toEffects(T, d, {}); return [f.measure, f.scale, f.studies[0].yi]; };
  assert.deepEqual(y("HR"), ["HR", "log", Math.log(2)]); assert.deepEqual(y("logHR"), ["HR", "log", 2]); assert.deepEqual(y("difference"), ["effect", "identity", 2]); assert.deepEqual(y("ratio"), ["ratio", "log", Math.log(2)]);
});

test("percentages with group sizes become whole people", () => {
  const { T, d } = look(A.withReading("s,p1,N1,p2,N2\nA,12.5,80,10,81\nB,33.3,60,120,50\n", { columns: { kind: "binary", label: "s", ev1: "p1", n1: "N1", ev0: "p2", n0: "N2", counts: "percent" }, rows: [] }));
  assert.deepEqual(T.rows.map((r) => [r[1], r[3]]), [["10", "8"], ["20", "NA"]]); assert.equal(d.type, "binary"); assert.match(T.notes.join(" "), /worked out from the percentages/);
});

test("headers of netmeta, meta and RevMan Web are known; empty columns are not used", () => {
  assert.equal(look("studlab,treat1,treat2,TE,seTE\nA,x,y,1,1\nB,x,z,1,1\n").d.layout, "contrast"); assert.equal(look("study,event.e,n.e,event.c,n.c\nA,1,10,2,10\n").d.type, "binary");
  assert.equal(look("analysis,study,events_e,n_e,mean_e,sd_e,events_c,n_c,mean_c,sd_c,estimate,se\n1.1,A,,10,1,2,,11,2,2,,\n1.1,B,,10,1,2,,11,2,2,,\n").d.type, "continuous");
});

test("rows that compare several pairs of treatments are a network; one pair is an ordinary table", () => {
  const { T, d } = look(HR); assert.equal(d.type, "network"); assert.match(d.reasons.join(" "), /3 different comparisons of 3 treatments/); assert.match(d.reasons.join(" "), /first row that is A compared with C/);
  const plan = P.propose(P.design(T, d)), out = P.run(plan, T, d), main = out.results.find((r) => r.primary); assert.match(main.say[0], /lower hazard/); assert.ok(main.nums["B vs A estimate"] !== undefined || main.nums["A vs C estimate"] !== undefined);
  const one = look(HR.replace("T3,B,C", "T3,A,C").replace("T4,A,B", "T4,A,C")).d; assert.equal(one.type, "effect-ci"); assert.equal(one.pooled, undefined);
  assert.equal(look("study,treatment,control,events1,n1,events2,n2\nA,Drug,Placebo,1,10,2,10\nB,Drug,Placebo,1,10,2,10\n").d.type, "binary");
  assert.equal(look("study,arm1,arm2,yi,se\nA,50,48,0.1,0.1\nB,30,33,0.1,0.1\nC,20,24,0.3,0.1\n").d.type, "effect-se"); // sizes, not names
  const forced = look(A.withReading(HR, { columns: { kind: "effect", label: "Trial", est: "HR", lo: "lower", hi: "upper", scale: "HR" }, rows: [] })); assert.equal(forced.d.type, "effect-ci"); assert.ok(A.validate(forced.T, forced.d).some((f) => f.code === "MIXED_COMPARISONS"));
});

test("a study name merged over its arms belongs to every arm; a merged number is not repeated in silence", () => {
  const H = ["study", "treatment", "mean", "sd", "n"], body = [["S1", "A", "1.0", "0.9", "30"], [, "B", "1.4", "1", "31"], [, "C", "2.1", "1.1", "29"], ["S2", "A", "0.9", "1", "40"], [, "B", "1.2", "0.9", "41"], ["S3", "B", "1.1", "1", "25"], [, "C", "2.0", "1", "24"]];
  const at = (r0, r1, c) => ({ r0, r1, c0: c, c1: c }), sheet = (rows, merges) => X.table({ name: "s", rows, merges, hiddenRows: 0 }, known), typed = body.map((r, i) => [["S1", "S1", "S1", "S2", "S2", "S3", "S3"][i], ...r.slice(1)]);
  const t = sheet([H, ...body], [at(1, 3, 0), at(4, 5, 0), at(6, 7, 0)]); assert.equal(t.text, [H, ...typed].map((r) => r.join("\t")).join("\n")); assert.match(t.notes.join(" "), /repeated in each of those rows \(study\)/);
  const { T, d } = look(t.text); assert.equal(d.type, "network"); assert.equal(N.read(T, d, "MD").S.length, 3); assert.equal(N.read(T, d, "MD").S[0].arms.length, 3);
  const n = body.map((r) => r.slice()); n[1][4] = n[2][4] = undefined; n[0][4] = "90"; const u = sheet([H, ...n], [at(1, 3, 0), at(4, 5, 0), at(6, 7, 0), at(1, 3, 4)]);
  assert.match(u.text, /\nS1\tB\t1\.4\t1\t\n/); assert.match(u.notes.join(" "), /A number in n is merged over several rows.*total/);
  const y = sheet([["year", ...H], ...typed.map((r) => ["1999", ...r]).map((r, i) => (i === 1 ? [undefined, ...r.slice(1)] : r))], [at(1, 2, 0)]); assert.match(y.text, /\n1999\tS1\tB/);
  // the same rule in the first column: a number is repeated there only as the name of the study
  const front = (name, study) => sheet([[name, study, "treatment", "mean", "sd"], ["90", "S1", "A", "1.0", "0.9"], [, , "B", "1.4", "1"], [, , "C", "2.1", "1.1"]], [at(1, 3, 0), at(1, 3, 1)]);
  for (const name of ["n", "N", "Total", "Sample size", "Study size", "Trial n", "n_obs", "Person-years"]) { const f = front(name, "study"); assert.match(f.text, /\n90\tS1\tA\t1\.0\t0\.9\n\tS1\tB\t1\.4\t1\n\tS1\tC/, name); assert.ok(f.notes.join(" ").includes("A number in " + name + " is merged over several rows"), name); }
  assert.match(front("nobs", "Source").text, /\n90\tS1\tA.*\n\tS1\tB/);
  for (const name of ["year", "pub_year", "PubYear", "Publication year"]) assert.match(front(name, "study").text, /\n90\tS1\tA.*\n90\tS1\tB/, name);
  const two = X.table({ name: "s", hiddenRows: 0, rows: [["n", "study", "treatment", "Result"], [, , , "mean", "sd"], ["90", "S1", "A", "1.0", "0.9"], [, , "B", "1.4", "1"]], merges: [at(0, 1, 0), at(0, 1, 1), at(0, 1, 2), { r0: 0, r1: 0, c0: 3, c1: 4 }, at(2, 3, 0), at(2, 3, 1)] }, () => true); assert.match(two.text, /\n\tS1\tB\t1\.4\t1$/, "a heading over two rows");
  for (const name of ["study", "Study ID", "ID", "Trial number", "No.", ""]) { const f = sheet([[name, "treatment", "mean", "sd", "n"], ...body.map((r) => (r[0] ? [r[0].slice(1), ...r.slice(1)] : r))], [at(1, 3, 0), at(4, 5, 0), at(6, 7, 0)]); assert.deepEqual(f.text.split("\n").slice(1).map((l) => l.split("\t")[0]), ["1", "1", "1", "2", "2", "3", "3"], name || "no name"); }
  // headings in two rows: the heading above counts too, wherever the column stands
  const grouped = (over, name, place) => { const put = (r, x) => [...r.slice(0, place), ...x, ...r.slice(place)]; // two columns under one heading; the first of them holds the merged number
    return X.table({ name: "s", hiddenRows: 0, rows: [put(["Label", "Arm", "Result", , ], [over, undefined]), put([, , "mean", "sd"], [name, "note"]), put(["S1", "A", "1.0", "0.9"], ["2001", "x"]), put(["S1", "B", "1.4", "1"], [undefined, "y"]), put(["S1", "C", "2.1", "1.1"], [undefined, "z"])],
      merges: [{ r0: 0, r1: 0, c0: place, c1: place + 1 }, { r0: 0, r1: 0, c0: place > 2 ? 2 : 4, c1: place > 2 ? 3 : 5 }, at(2, 4, place)] }, (t) => /Result mean/.test(t.split("\n")[0])).text.split("\n").slice(1).map((l) => l.split("\t")[place]); };
  for (const place of [0, 2, 4]) {
    for (const [over, name] of [["year", "value"], ["pub_year", "value"], ["study_id", "value"], ["trial no", "value"], ["id", "value"], ["Study", "no"], ["Year", "of publication"], ["Details", "year"], ["Details", "Study ID"], ["Study and participants", "study id"]]) assert.deepEqual(grouped(over, name, place), ["2001", "2001", "2001"], [over, name, place].join());
    for (const [over, name] of [["Study", "n"], ["Study", "total"], ["Participants", "value"], ["Study size", "value"], ["Study", "mean"], ["Trial results", "mean"]]) assert.deepEqual(grouped(over, name, place), ["2001", "", ""], [over, name, place].join());
  }
  assert.equal(sheet([["Title"], [], H, ...typed], [at(0, 1, 0)]).text, [H, ...typed].map((r) => r.join("\t")).join("\n"), "a merged title above the table is left alone");
});

test("studies with three treatments need every comparison, once, and numbers that fit together", () => {
  const read = (rows) => { const { T, d } = look("study,treat1,treat2,TE,seTE\nX,A,B,0.1,0.2\nY,B,C,0.2,0.2\n" + rows); return N.read(T, d); };
  assert.match(read("Z,A,B,0.1,0.2\nZ,A,C,0.3,0.2\n").notes.join(" "), /needs every comparison among them: Z \(2 of 3\)/);
  assert.match(read("Z,A,B,0.1,0.2\nZ,B,A,0.3,0.2\n").notes.join(" "), /compared twice: Z/); assert.match(read("Z,A,B,0.1,0.2\nZ,B,C,0.2,0.2\nZ,A,C,-0.3,0.2\n").notes.join(" "), /do not fit together: Z/);
  const near = read("Z,A,B,0.1,0.2\nZ,B,C,0.2,0.2\nZ,A,C,0.31,0.2\n"); assert.match(near.notes.join(" "), /rounded effects/); const r = near.S.find((s) => s.id === "Z").rows, v = Object.fromEntries(r.map((x) => [x.t1 + x.t2, x.est])); assert.deepEqual([v.BA, v.CB, v.CA], [0.1, 0.2, 0.31], "used as entered");
  assert.match(read("Z,A,B,0.1,0.1\nZ,B,C,0.2,0.1\nZ,A,C,0.3,0.9\n").notes.join(" "), /do not fit together: Z/, "standard errors that no covariance has");
  // four arms: standardised differences whose standard errors are not sums of one variance per arm (as meta::pairwise gives them) stay as typed
  const se = [0.24332, 0.251, 0.262, 0.2441, 0.2533, 0.2498], four = read(["A,B,0.4", "A,C,0.9", "A,D,1.6", "B,C,0.5", "B,D,1.2", "C,D,0.7"].map((r, i) => "Z," + r + "," + se[i] + "\n").join("")).S.find((s) => s.id === "Z").rows;
  four.forEach((r, i) => assert.ok(Math.abs(r.se - se[i]) < 1e-15)); assert.deepEqual(four.map((r) => r.est), [0.4, 0.9, 1.6, 0.5, 1.2, 0.7]);
  assert.match(read("Z,A,A,0.1,0.2\n").notes.join(" "), /compared with itself/);
});

test("the chosen model is used for subgroups and heterogeneity and named beside the numbers; spellings are one group", () => {
  const t = "study,yi,se,kind\nA,0.2,0.1,Raw\nB,0.5,0.15,raw\nC,-0.1,0.1,RAW\nD,0.9,0.2,Cooked\nE,0.6,0.1,cooked\nF,0.3,0.1,Cooked\n", { T, d } = look(t);
  const run = (set) => { const p = P.propose(P.design(T, d)); Object.entries(set).forEach(([o, v]) => P.setOption(p, "main", o, v)); p.items.forEach((i) => P.setOn(p, i.id, true)); return P.run(p, T, d); };
  const dl = run({ estimator: "DL" }), sub = dl.results.find((r) => r.id === "sub:kind"), het = dl.results.find((r) => r.id === "het");
  assert.deepEqual(sub.rows.map((r) => [r[0], r[1]]), [["Raw", "3"], ["Cooked", "3"]]); assert.match(sub.warn.join(" "), /other capital letters: raw, RAW, cooked/); assert.equal(sub.head[3], "tau-squared (DL)"); assert.match(sub.say[0], /DL, Cochrane interval rule/);
  assert.match(het.say[0], /\(DL\)/); assert.ok(Math.abs(het.nums.tau2 - dl.results[0].nums.tau2) < 1e-12);
  const fe = run({ model: "common" }), s2 = fe.results.find((r) => r.id === "sub:kind"); assert.match(s2.say[0], /common-effect model/); const w = [100, 1 / 0.0225, 100], mu = (0.2 * w[0] + 0.5 * w[1] - 0.1 * w[2]) / (w[0] + w[1] + w[2]); assert.ok(Math.abs(s2.nums["group 1 estimate"] - mu) < 1e-12);
});

test("tables leave as CSV that no spreadsheet runs as a formula", () => {
  const K = require("../../../../shared/plan-package.js"); assert.equal(K.csv(["a", "b,c"], [["=1+1", "-0.5"], ["-x", 'say "no"'], ["@s", null]]), "\ufeffa,\"b,c\"\r\n'=1+1,-0.5\r\n'-x,\"say \"\"no\"\"\"\r\n'@s,\r\n"); assert.equal(K.fileName("Subgroups by kind: Ä"), "subgroups-by-kind");
});

test("metafor's ri and ni are a correlation; one n for two groups of means is asked about, not guessed", () => {
  assert.equal(look("study,ri,ni\nA,0.32,85\nB,0.45,120\n").d.type, "correlation");
  const raw = "study,m1,sd1,m0,sd0,n\nA,10,2,8,2,20\nB,12,3,9,3,31\n", q = look(raw).d; assert.equal(q.type, null); assert.equal(q.ask, "people"); assert.match(q.reasons[0], /size of each group, or the total/);
  const v = (people) => { const c = { kind: "continuous", label: "study", m1: "m1", sd1: "sd1", n1: "n", m0: "m0", sd0: "sd0", n0: "n" }; if (people) c.people = people; const { T, d } = look(A.withReading(raw, { columns: c, rows: [] })); assert.equal(d.type, "continuous"); return A.toEffects(T, d, { measure: "MD" }).studies.map((s) => s.vi); };
  const near = (a, b) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < 1e-12)); near(v(), [8 / 20, 18 / 31]); near(v("total"), [8 / 10, 9 / 16 + 9 / 15]);
});

test("a network table with two effect columns uses the one its limits belong to and names the other", () => {
  const { d } = look("study,treat1,treat2,logHR,HR,lower,upper\nA,x,y,-0.223,0.8,0.6,1.07\nB,x,z,-0.105,0.9,0.7,1.16\nC,y,z,0.095,1.1,0.8,1.51\n");
  assert.equal(d.type, "network"); assert.equal(d.layout, "contrast"); assert.equal(d.headers[d.mapping.est], "HR");
  assert.match(d.reasons.join(" "), /Column logHR also looks like an effect size and is not used/);
});

test("a table of effects matched by hand still carries its number of people", () => {
  const { d } = look(A.withReading("trial,Outcome value,Spread,N\nA,0.1,0.1,120\nB,0.4,0.2,80\n", { columns: { kind: "effect", est: "Outcome value", se: "Spread" }, rows: [] }));
  assert.equal(d.type, "effect-se"); assert.equal(d.headers[d.mapping.total !== undefined ? d.mapping.total : d.mapping.n], "N");
});
