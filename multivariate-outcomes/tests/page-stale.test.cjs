// Break-it review of #797: results must not outlive the inputs they came from, and a blank number is not 0.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
const E = require("../../shared/multivariate-outcomes.js");

function loadPage() {
  const els = {};
  const el = (id) => (els[id] ??= { id, value: "", innerHTML: "", hidden: false, textContent: "", on: {}, attrs: {},
    addEventListener(t, fn) { (this.on[t] ??= []).push(fn); }, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; } });
  const fire = (id, type) => (el(id).on[type] || []).forEach((fn) => fn({ type, target: el(id) }));
  const src = /<textarea id="src"[^>]*>([\s\S]*?)<\/textarea>/.exec(html)[1];
  Object.assign(el("src"), { value: src }); el("method").value = "REML"; el("wmode").value = "given";
  el("rho-common").value = "0.5"; el("sens-from").value = "0"; el("sens-to").value = "0.9"; el("sens-step").value = "0.3";
  const window = { AlmMultivariateOutcomes: E };
  const document = { getElementById: el, body: { setAttribute() {} }, querySelectorAll: () => [] };
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].pop()[1];
  vm.runInNewContext(script, { window, document, navigator: {}, setTimeout: () => 0, Number, Math, String });
  return { el, fire, window };
}

for (const [id, type] of [["src", "input"], ["method", "change"], ["wmode", "change"], ["rho-common", "input"], ["sens-from", "input"], ["sens-to", "input"], ["sens-step", "input"], ["ex-hsls", "click"], ["ex-ishak", "click"]])
  test(`results and R script are cleared when ${id} changes after a fit`, () => {
    const p = loadPage(); p.fire("btn-run", "click");
    assert.match(p.el("result").innerHTML, /tbl-outcomes/); assert.match(p.el("rscript").value, /rma\.mv/);
    p.fire(id, type);
    assert.doesNotMatch(p.el("result").innerHTML, /tbl-outcomes/); assert.match(p.el("result").innerHTML, /Press <strong>Fit/);
    assert.equal(p.el("rscript").value, ""); assert.equal(p.el("rbox").hidden, true); assert.equal(p.window.__almMVO.last, null);
  });

test("a blank common correlation or range value is refused, not read as 0", () => {
  const p = loadPage(); p.el("wmode").value = "common"; p.el("rho-common").value = ""; p.fire("btn-run", "click");
  assert.match(p.el("result").innerHTML, /class="error"/);
  for (const id of ["sens-from", "sens-to"]) {
    const q = loadPage(); q.el("wmode").value = "sens"; q.el(id).value = ""; q.fire("btn-run", "click");
    assert.match(q.el("result").innerHTML, /class="error"/);
  }
});
