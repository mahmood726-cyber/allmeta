// nmi: a treatment called "constructor" or "__proto__" must be analysed like any other name. The page's
// capitals check kept names in a plain object, so these two threw and the page was left blank with no message.
import test from "node:test";
import assert from "node:assert/strict";
import { loadPage } from "./helpers/page-vm.mjs";

const ROWS = [
  ["T1", "A", "B", "0", "0.30", "0.44", "1", "1.30", "0.22"],
  ["T2", "A", "B", "0", "0.42", "0.46", "1", "1.24", "0.24"],
  ["T3", "A", "C", "0", "0.55", "0.22", "1", "2.05", "0.44"],
  ["T4", "A", "C", "0", "0.48", "0.24", "1", "2.12", "0.46"],
];

function run(name) {
  const p = loadPage("nmi/index.html", { shared: ["shared/nma-multiarm-v1.js", "shared/nmi.js"], pick: (s) => /function readRows/.test(s) });
  const trs = ROWS.map((r) => {
    const inputs = r.map((v) => ({ value: v === "C" ? name : v }));
    return { querySelectorAll: () => inputs };
  });
  p.ctx.document.querySelectorAll = (sel) => (sel === "#rows tr" ? trs : []);
  for (const [id, v] of [["xstar", "0.5"], ["ref", "A"], ["model", "fe"], ["cov", "common"], ["alpha", "0.05"]]) p.el(id).value = v;
  const added = [];
  p.el("net").appendChild = (tr) => added.push(tr.innerHTML);
  p.fire("run");
  return { err: p.el("err").textContent, rows: added };
}

test("treatment names that are Object properties give the same numbers as an ordinary name", () => {
  const base = run("C");
  assert.equal(base.err, "");
  assert.equal(base.rows.length, 3);
  for (const name of ["constructor", "__proto__", "toString"]) {
    const r = run(name);
    assert.equal(r.err, "", name);
    assert.deepEqual(r.rows.map((h) => h.split(name).join("C")).sort(), [...base.rows].sort(), name);
  }
});
