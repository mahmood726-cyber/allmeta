// The ledger of pages with an in-page R check (pages.json) must equal the pages that SOURCE says have one.
// The population is derived from the committed tree by population.cjs, never from the ledger.
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
const { derive, callsRunner } = require("../population.cjs");
const ledger = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "pages.json"), "utf8"));
const found = derive("HEAD");
const uniq = a => [...new Set(a)].sort();

test("population is not empty and finds pages an incomplete hand list missed", () => {
  assert.ok(found.length > 30, "only " + found.length);
  for (const p of ["benefit-risk/index.html", "gsdesign/index.html", "webr-validator/index.html"]) assert.ok(found.some(f => f.html === p), p);
});
test("every page in source is either checked or excluded with a reason, and nothing else is listed", () => {
  const checked = ledger.pages.map(p => p.html), excluded = ledger.excluded.map(e => e.html);
  assert.deepEqual(checked.filter(h => excluded.includes(h)), [], "listed both as checked and as excluded");
  assert.equal(uniq(checked).length, checked.length, "duplicate page");
  assert.deepEqual(uniq([...checked, ...excluded]), uniq(found.map(f => f.html)));
  for (const e of ledger.excluded) assert.ok(e.reason && e.reason.length > 20, e.html + " has no reason");
});
test("planted page: a page that calls the runner is seen, a page that only links to the validator is not", () => {
  assert.equal(callsRunner("x.innerHTML='';window.AlmWebR.runR({script:s})"), true);
  assert.equal(callsRunner("AlmValidate.mount(host, adapter)"), true);
  assert.equal(callsRunner("webrInstance = new WebR();"), true);
  assert.equal(callsRunner("<a href='../webr-validator/index.html?fromBus=1'>Verify in R</a>"), false);
  assert.equal(callsRunner("<script src='../shared/webr-runner.js'></script>"), false);
});
