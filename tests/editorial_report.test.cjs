"use strict";
// shared/editorial-report.js: the interactive report must carry exactly the page's numbers, make no network request, and escape user text.
const assert = require("node:assert");
global.window = global;
require("../shared/ma-core.js");
const A = require("../shared/analyse-my-data.js");
require("../shared/analysis-report.js");
const bi = require("../shared/build-info.js");
const E = require("../shared/editorial-report.js");
const ex = require("../analyse-my-data/examples.js");

function make(text, measure, label) {
  const t = A.parseTable(text), det = A.detect(t), fx = A.toEffects(t, det, { measure }), an = A.analyse(fx, {});
  if (label) fx.studies[0].label = label;
  return { fx, an, html: E.build({ title: "T", fx, an, A, findings: [], interpretation: A.interpret(fx, an), methods: "m", script: "library(metafor)", text, measureName: A.shortName(fx), buildInfo: bi, when: "2027-01-01" }) };
}
const r = make(ex["binary-bcg"].text, "RR");
const P = E.payload({ fx: r.fx, an: r.an, A, measureName: "risk ratio" });
const fp = A.figures(r.an.shown.lo, r.an.shown.hi, 1);
assert.strictEqual(P.pooled.str, fp(r.an.shown.est) + " (95% CI " + fp(r.an.shown.lo) + " to " + fp(r.an.shown.hi) + ")", "pooled string equals the page's");
assert.strictEqual(P.pooled.est, r.an.shown.est);
// leave-one-out equals a fresh analysis without that study
P.loo.forEach((l, i) => { const sub = Object.assign({}, r.fx, { studies: r.fx.studies.filter((_, j) => j !== i) }); assert.strictEqual(l.est, A.analyse(sub, {}).shown.est); });
assert.strictEqual(P.loo.length, 13);
// no network: CSP forbids it and the file names no external address in a src/href/url()
assert.ok(/Content-Security-Policy[^>]*default-src 'none'/.test(r.html));
assert.ok(!/(src|href)=["']https?:/i.test(r.html) && !/url\(\s*["']?https?:/i.test(r.html));
assert.ok(!/@import/.test(r.html));
// hostile label is escaped in the page and in the embedded JSON
const h = make(ex["binary-bcg"].text, "RR", '</script><img src=x onerror=alert(1)>');
assert.ok(!h.html.includes('<img src=x'), "label escaped");
assert.ok(h.html.split("</script>").length === 4, "only our own script blocks close");
// data as entered is embedded and hash stored
assert.ok(r.html.includes("Aronson 1948,4,123,11,139") && /[0-9a-f]{64}/.test(r.html));
console.log("editorial_report ok");
// page-report document: offline, escaped, provenance present
global.document = undefined;
const Pg = require("../shared/editorial-report-page.js");
const doc = Pg.buildDocument({ title: "<b>T</b>", sections: [{ heading: "H<", html: "<table><tbody><tr><td>1</td></tr></tbody></table>" }], data: "a,b</script><x>", script: "x <- 1", dataHash: "ab", buildInfo: bi, when: "2027-01-01" });
assert.ok(/default-src 'none'/.test(doc) && !/(src|href)=["']https?:/i.test(doc));
assert.ok(!doc.includes("<b>T</b>") && doc.includes("&lt;b&gt;T&lt;/b&gt;") && !doc.includes("a,b</script>"));
console.log("editorial_report_page ok");

// The CSV writers inside the two report files: text that starts a formula is guarded, numbers stay numbers.
function writer(html, name) { const m = html.match(new RegExp("function " + name + "\\(x\\)\\s*\\{.*\\}")); assert.ok(m, name + " in the file"); return new Function(m[0] + ";return " + name)(); }
[writer(r.html, "csvCell"), writer(doc, "cell")].forEach((cell) => {
  ["-1.20", "-0.05", "+3", "-1e-5", "0.3"].forEach((v) => assert.strictEqual(cell(v), v));
  ["=E", "+cmd", "-cmd", "@x", "-1+2"].forEach((v) => assert.strictEqual(cell(v), "'" + v));
});
// data that hold a closing script tag come back unchanged, so the stored hash still matches
const odd = "study,md,se\nA</script>,-1,0.3\nB,-2,0.4\nC,0.5,0.3";
assert.strictEqual(JSON.parse(make(odd, "MD").html.match(/id="ahm-raw">([^<]*)</)[1]).text, odd);
assert.strictEqual(JSON.parse(Pg.buildDocument({ title: "T", sections: [], data: odd }).match(/id="ahm-raw">([^<]*)</)[1]), odd);
// a proportion has no "no effect" value: no reference line, and the axis is not stretched to 50%
const pr = make("study,events,total\nA,3,100\nB,5,120\nC,2,90", "PLO");
assert.strictEqual(E.payload({ fx: pr.fx, an: pr.an, A }).scale, "logit");
assert.strictEqual(E.payload({ fx: pr.fx, an: pr.an, A }).nullT, null);
assert.strictEqual(P.nullT, 0);
console.log("editorial_report writers ok");

// models: the page's own analysis is first, every model has leave-one-out and cumulative results from A.analyse
assert.ok(P.models.length >= 5 && P.models[0].pooled.est === r.an.shown.est);
P.models.forEach((m) => { assert.strictEqual(m.loo.length, 13); assert.strictEqual(m.cum[0], null); assert.ok(m.cum[12].est > 0); });
const dl = A.analyse(r.fx, { method: "DL", knha: false });
assert.strictEqual(P.models.find((m) => m.key === "DL-z").pooled.est, dl.shown.est);
assert.strictEqual(P.baujat.length, 13); assert.strictEqual(P.galbraith.pts.length, 13);
console.log("editorial_report models ok");
// saved figures (SVG/PNG) must carry the class-based styles, or the interval lines, no-effect line and diamond colour are lost
assert.ok(/\.ci\{stroke:#111\}/.test(r.html) && /\.dia\{fill:#b3261e\}/.test(r.html) && /\.nl\{stroke:#666/.test(r.html), "saved figures carry the .ci/.dia/.nl rules");
console.log("editorial_report saved-figure styles ok");
