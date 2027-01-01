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
