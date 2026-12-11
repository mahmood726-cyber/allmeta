// Beats-R B3: the source defines RP twice. Patel et al. (2015) text: difference between the 99th and 1st
// percentiles of -log10(p). The authors' code (chiragjp/voe R/post_process.R::summary_vibration):
// -log10(quantile(p, .01)) + log10(quantile(p, .99)), i.e. percentiles of p, then -log10. With type-7
// interpolation these differ. The authors' code reports one; the app reports both, and its code-definition
// RP equals the authors' function output.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const h = require("./harness.cjs");

test("RP (code) matches the authors' summary_vibration; RP_text is also reported and can differ", () => {
  const fx = h.loadFixture(), V = h.loadEngine();
  let maxGap = 0, gapCase = null;
  for (const c of Object.values(fx.cases)) {
    const { data, cfg } = h.caseInput(c);
    const S = V.run(data, cfg).summary;
    const A = c.result.authors;
    assert.ok(Math.abs(S.RP - A.rPvalue) <= 1e-6 * Math.max(1, A.rPvalue), c.id);
    assert.ok(Math.abs(S.RP_text - c.result.summary.RP_text) <= 1e-6, c.id);
    assert.equal(Object.keys(A).some((k) => /text/i.test(k)), false, "the authors' output has only one RP");
    const gap = Math.abs(S.RP_text - S.RP);
    if (gap > maxGap) { maxGap = gap; gapCase = c.id; }
  }
  assert.ok(maxGap > 0.1, "the two definitions differ materially on at least one corpus case");
  console.log(`largest RP(text) - RP(code) gap: ${maxGap.toFixed(4)} in ${gapCase}`);
});
