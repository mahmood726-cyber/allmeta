// mixmeta 1.2.2 register row 14 (a value that is not an estimate is printed as one), tested on
// dta-glmm. The correlation between logit sensitivity and logit specificity is not defined when a
// between-study variance is 0, and not identified when no study reports both groups. On main the
// page printed the variance as "0" and beside it a correlation such as -0.6787 (what was left in
// the Cholesky factor, variance 1e-28), and for studies that each report one group only it printed
// the starting value 0.0000.
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { loadPage, text } from "./helpers/page-vm.mjs";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const G = require(path.join(root, "shared/dta-glmm.js"));
const r = (tp, fn, fp, tn) => ({ tp, fn, fp, tn });

const TWO_SAME = [r(40, 10, 10, 90), r(40, 10, 10, 90)];
const EQUAL_SENS = [r(40, 10, 10, 90), r(80, 20, 5, 95), r(20, 5, 30, 70), r(60, 15, 12, 188), r(100, 25, 40, 60), r(40, 10, 3, 97)];
const ONE_GROUP_EACH = [r(40, 10, 0, 0), r(80, 5, 0, 0), r(20, 30, 0, 0), r(60, 2, 0, 0), r(0, 0, 30, 70), r(0, 0, 5, 95), r(0, 0, 50, 50), r(0, 0, 1, 120)];
const AUDITC = [[47, 9, 101, 738], [126, 51, 272, 1543], [19, 10, 12, 192], [36, 3, 78, 276], [130, 19, 211, 959], [84, 2, 68, 89], [68, 0, 112, 423], [752, 0, 3226, 2977], [59, 5, 55, 136], [142, 50, 571, 2788], [137, 24, 107, 358], [57, 3, 103, 437], [34, 1, 21, 56], [152, 51, 88, 264]].map((a) => r(...a));

function page(studies) {
  const p = loadPage("dta-glmm/index.html", { shared: ["shared/dta-glmm.js", "dta-glmm/page-kit.js"], pick: (s) => s.includes("AlmDtaGlmm") });
  // the helper stubs window.alm; give the page a real "run" and load its script again in the same context
  p.ctx.alm = { analysisLifecycle: (fn) => fn }; p.ctx.document.dispatchEvent = () => true;
  const script = [...p.html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes("AlmDtaGlmm"));
  p.el("f-data").value = "study,TP,FN,FP,TN\n" + studies.map((d, i) => `S${i + 1},${d.tp},${d.fn},${d.fp},${d.tn}`).join("\n");
  p.el("f-nagq").value = "1"; p.el("f-level").value = "0.95";
  vm.runInContext(script, p.ctx);
  p.fire("btn-run");
  return text(p.el("result").innerHTML);
}

test("engine: no correlation is reported when a between-study variance is 0", () => {
  for (const [name, s] of [["two identical studies", TWO_SAME], ["equal sensitivities", EQUAL_SENS]]) {
    const f = G.fit(s);
    assert.ok(f.between.varSens < 1e-10, name);
    assert.equal(f.between.corr, null, `${name}: correlation ${f.between.corr} reported with variance ${f.between.varSens}`);
    assert.equal(f.between.corrUndefined, "zero variance");
    assert.equal(f.between.onBoundary, true);
  }
});

test("engine: no correlation is reported when no study has both groups (it is the starting value)", () => {
  const f = G.fit(ONE_GROUP_EACH);
  assert.ok(f.between.varSens > 0.1 && f.between.varSpec > 0.1);
  assert.equal(f.between.corr, null, `correlation ${f.between.corr}`);
  assert.equal(f.between.corrUndefined, "no study with both groups");
});

test("page: the table says the correlation is not defined beside a variance of 0", () => {
  const t = page(EQUAL_SENS);
  assert.match(t, /Variance of logit sensitivity 0 \(SD 0\)/);
  assert.match(t, /Correlation of logit sensitivity and logit specificity not defined \(a variance is 0\)/, t.slice(0, 900));
});

test("page: studies with one group each: correlation not estimable, and the page says what the regions assume", () => {
  const t = page(ONE_GROUP_EACH);
  assert.match(t, /Correlation of logit sensitivity and logit specificity not estimable \(no study reports both groups\)/, t.slice(0, 900));
  assert.match(t, /No study reports both diseased and non-diseased participants/);
});

test("the page's default example (AuditC) keeps its correlation", () => {
  const f = G.fit(AUDITC);
  assert.ok(Math.abs(f.between.corr - -0.8178518555) < 1e-8, String(f.between.corr));
  assert.ok(f.between.corrUndefined == null);
  assert.match(page(AUDITC), /Correlation of logit sensitivity and logit specificity -0\.8179/);
});
