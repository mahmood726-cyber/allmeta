// crossed-ma: nested groups must stay apart whatever their labels contain (mixmeta 1.2.2 register row 16: its
// getGroups pastes the outer and inner labels with "-", so 24 groups became fewer).
//  1. The engine keyed a combination of columns by its labels joined with U+0000; outer "a0" + inner "b\0x" and
//     outer "a0\0b" + inner "x" were one group (24 inner groups read as 18). A pasted table or a CSV file can
//     hold that character.
//  2. The exported R script wrote `~ 1 | outer/inner`, for which metafor 4.8-0 pastes the labels with "/", and
//     `interaction(a, b)` for a:b, which pastes with ".": with such labels R fits 18 groups where the page fits 24
//     (for the rows of build() below: logLik 12.780731 with 18 groups, 11.812903 with 24), and the script's own
//     "# Page result" line no longer described what the script computed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const G = require("../../../../shared/crossed-ma.js");
const K = require("../../../../crossed-ma/page-kit.js");
const html = readFileSync(new URL("../../../../crossed-ma/index.html", import.meta.url), "utf8");
const exporter = html.slice(html.indexOf("    function rVar("), html.indexOf("    var run = window.alm.analysisLifecycle"));

// 48 rows, 18 outer and 24 inner groups; six pairs collide when the labels are pasted with `sep`.
function build(sep) {
  let s = 12345; const u = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pairs = [];
  for (let i = 0; i < 6; i++) { pairs.push(["a" + i, "b" + sep + "x"]); pairs.push(["a" + i + sep + "b", "x"]); }
  for (let i = 0; i < 6; i++) { pairs.push(["p" + i, "q"]); pairs.push(["p" + i, "r"]); }
  const d = { outer: [], inner: [], yi: [], vi: [] };
  pairs.forEach(([o, i], g) => { for (let j = 0; j < 2; j++) { d.outer.push(o); d.inner.push(i); d.vi.push(0.01 + 0.02 * u()); d.yi.push(Math.sin(7 * g + 1) * 0.4 + 0.2 * (u() - 0.5)); } });
  return d;
}
const fitNested = (d, terms = ["outer/inner"]) => G.fit({ yi: d.yi, vi: d.vi, columns: { outer: d.outer, inner: d.inner }, terms, profile: false });
// the same groups named by integer codes, as two crossed terms: no pasting can touch them
function codes(d) {
  const o = new Map(), i = new Map();
  const oc = d.outer.map(x => o.get(x) ?? (o.set(x, o.size), o.get(x)));
  const ic = d.outer.map((x, r) => { const k = JSON.stringify([x, d.inner[r]]); return i.get(k) ?? (i.set(k, i.size), i.get(k)); });
  return { fit: G.fit({ yi: d.yi, vi: d.vi, columns: { o: oc.map(String), g: ic.map(String) }, terms: ["o", "g"], profile: false }), nInner: i.size, nOuter: o.size, ic };
}

for (const sep of ["\u0000", "-", "/", ":", "|", ".", " ", "_", " : ", '","', "\\"]) {
  test(`nested term, labels containing ${JSON.stringify(sep)}: 24 inner groups, and the fit of the same groups given as codes`, () => {
    const d = build(sep), f = fitNested(d), c = codes(d);
    assert.equal(c.nInner, 24); assert.equal(c.nOuter, 18);
    assert.deepEqual(f.terms.map(t => t.levels), [18, 24]);
    assert.ok(Math.abs(f.logLik - c.fit.logLik) < 1e-9, `logLik ${f.logLik} vs codes ${c.fit.logLik}`);
    f.sigma2.forEach((s2, j) => assert.ok(Math.abs(s2 - c.fit.sigma2[j]) < 1e-9));
  });
}

test("a:b term with colliding labels: one level per distinct pair, and logLikAt agrees with fit", () => {
  const d = build("\u0000"), input = { yi: d.yi, vi: d.vi, columns: { outer: d.outer, inner: d.inner }, terms: ["outer:inner"], profile: false };
  const f = G.fit(input);
  assert.equal(f.terms[0].levels, 24);
  assert.ok(Math.abs(G.logLikAt(input, f.sigma2).logLik - f.logLik) < 1e-10);
});

test("labels that differ only in case stay apart; the display label joins the parts with ' : '", () => {
  const d = build("-"); d.outer = d.outer.map((x, r) => (r % 2 ? x.toUpperCase() : x));
  assert.deepEqual(fitNested(d).terms.map(t => t.levels), [36, 48]);
});

const script = (d, terms) => { const input = { yi: d.yi, vi: d.vi, columns: { outer: d.outer, inner: d.inner }, terms, mods: null, R: null, method: "REML", test: "z", level: 0.95 };
  const fit = G.fit({ ...input, profile: false }); return { fit, code: vm.runInNewContext(exporter + "\nrScript()", { K, last: { input, fit } }) }; };

test("R script: labels with '/' in a nested term are exported as group codes, not as outer/inner", () => {
  const d = build("/"), { code } = script(d, ["outer/inner"]), c = codes(d);
  assert.ok(!/~ 1 \| outer\/inner/.test(code), "the pasted form would merge 24 groups into 18 in R");
  assert.match(code, /random = list\(~ 1 \| outer, ~ 1 \| alm_group_1_2\)/);
  const m = code.match(/alm_group_1_2 = c\(([^)]*)\)/);
  assert.ok(m, "the code column is in the data frame");
  const col = m[1].split(",").map(Number);
  assert.equal(new Set(col).size, 24);
  // the codes are the page's groups: same partition of the rows as the independent coding
  const pair = new Map(); col.forEach((v, r) => { assert.equal(pair.get(v) ?? c.ic[r], c.ic[r]); pair.set(v, c.ic[r]); });
  assert.match(code, /# alm_group_1_2: the groups of outer\/inner as codes/);
});

test("R script: labels with '.' in an a:b term are exported as group codes, not as interaction(a, b)", () => {
  const d = build("."), { code } = script(d, ["outer:inner"]);
  assert.ok(!/interaction\(/.test(code));
  assert.match(code, /random = list\(~ 1 \| alm_group_1_1\)/);
  assert.equal(new Set(code.match(/alm_group_1_1 = c\(([^)]*)\)/)[1].split(",").map(Number)).size, 24);
});

test("R script: labels that R does not merge keep the readable form (default example unchanged)", () => {
  for (const sep of ["-", ":", " ", "_"]) {
    assert.match(script(build(sep), ["outer/inner"]).code, /random = list\(~ 1 \| outer\/inner\)/);
    assert.match(script(build(sep), ["outer:inner"]).code, /random = list\(~ 1 \| interaction\(outer, inner\)\)/);
  }
  assert.match(script(build("."), ["outer/inner"]).code, /random = list\(~ 1 \| outer\/inner\)/);
  const ex = JSON.parse(html.match(/var EX = (\{.*\});/)[1]).konst;
  const t = K.parseTable(ex.text, { allowExtra: true, headerRequired: true, columns: [{ key: "yi", names: [], type: "number" }, { key: "vi", names: [], type: "number", required: false }] });
  const input = { yi: t.rows.map(r => r.values.yi), vi: t.rows.map(r => r.values.vi), columns: { district: t.rows.map(r => r.extra.district), school: t.rows.map(r => r.extra.school) }, terms: ["district/school"], mods: null, R: null, method: "REML", test: "z", level: 0.95 };
  const fit = G.fit({ ...input, profile: false });
  const code = vm.runInNewContext(exporter + "\nrScript()", { K, last: { input, fit } });
  assert.match(code, /random = list\(~ 1 \| district\/school\)/);
  assert.ok(!/alm_group/.test(code));
  assert.ok(Math.abs(fit.logLik - -7.9587240337) < 1e-8, "Konstantopoulos 2011, metafor logLik -7.95872403371");
});

test("the two log-likelihoods quoted at the top: 24 groups, and the 18 left after pasting with '/'", () => {
  const d = build("/"), g = d.outer.map((o, r) => o + "/" + d.inner[r]);
  const pasted = G.fit({ yi: d.yi, vi: d.vi, columns: { outer: d.outer, g }, terms: ["outer", "g"], profile: false });
  assert.deepEqual(pasted.terms.map(t => t.levels), [18, 18]);
  assert.ok(Math.abs(pasted.logLik - 12.780731) < 1e-5);
  assert.ok(Math.abs(fitNested(d).logLik - 11.812903) < 1e-5);
});

test("R script: a NUL character in a label, a column name or a known-matrix label is written as visible text", () => {
  const strings = (code, column) => code.match(new RegExp("  " + column + " = c\\((.*)\\),"))[1].split(", ");
  for (const terms of [["outer/inner"], ["outer:inner"]]) {
    const d = build("\u0000"), { code } = script(d, terms);
    assert.ok(!code.includes("\u0000"), "R cannot parse a script that holds U+0000");
    assert.match(code, /shown as <U\+0000>/);
    // still one label per label
    assert.deepEqual(new Set(strings(code, "outer")).size, new Set(d.outer).size);
    assert.deepEqual(new Set(strings(code, "inner")).size, new Set(d.inner).size);
  }
  // a label that already reads like the replacement stays apart from it
  const d = build("-"); d.outer[0] = d.outer[1] = "z\u0000"; d.outer[2] = d.outer[3] = "z<U+0000>";
  const col = strings(script(d, ["outer/inner"]).code, "outer");
  assert.equal(col[2], '"z<U+0000>"'); assert.equal(col[0], '"z<U+0000>#2"');
  // the replaced name of a grouping column, and a known correlation matrix with such labels
  const e = build("-"), labels = [...new Set(e.outer)], bad = labels.map(x => x + "\u0000"), name = "ou\u0000ter";
  const input = { yi: e.yi, vi: e.vi, columns: { [name]: e.outer.map(x => x + "\u0000"), inner: e.inner }, terms: [name, "inner"], mods: null,
    R: { [name]: { labels: bad, matrix: labels.map((_, i) => labels.map((_, j) => (i === j ? 1 : 0.2))) } }, method: "REML", test: "z", level: 0.95 };
  const fit = G.fit({ ...input, profile: false });
  const code = vm.runInNewContext(exporter + "\nrScript()", { K, last: { input, fit } });
  assert.ok(!code.includes("\u0000"));
  assert.match(code, /R = list\(`ou<U\+0000>ter` = R_/);
  assert.match(code, /match\(as\.character\(dat\$`ou<U\+0000>ter`\)/);
  assert.match(code, /dimnames = list\(c\("a0<U\+0000>"/);
  // ordinary labels: no mark and no note
  assert.ok(!/U\+0000/.test(script(build("-"), ["outer/inner"]).code));
});
