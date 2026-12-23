// Runs uncertainty-r-check.R in real WebR (Chromium; the shared runner is loaded from the Analyse page) against numbers from the page's JS. Needs a static server on ALM_BASE_URL
// (default http://localhost:8105) and Playwright. Skipped unless ALM_WEBR=1 (it downloads R). Statistical agreement, not bitwise:
// R uses its own RNG, so both comparisons are within 3 combined Monte Carlo standard errors (the bootstrap SE of a Luo mean from min/median/max is heavy-tailed: its own MC error is several percent).
if (!process.env.ALM_WEBR) { console.log("skipped: set ALM_WEBR=1"); process.exit(0); }
const fs = require("fs"), path = require("path"), assert = require("assert");
const { chromium } = require("playwright");
const U = require("../uncertainty.js"), K = require("../fivenum-estmeansd.js");
const s = { n: 200, min: 0.05, median: 1.1, max: 31 }, fit = K.bc(s), p = U.propagate(s, { B: 15000, seed: 7 });
// the page side of the coverage cell: 6000 datasets of the same benchmark generator (MC SE about 0.006)
const zf = U._normal(U._rng(424242)); let hit = 0; const JR = 6000, tru = Math.exp(0.5);
for (let r = 0; r < JR; r++) { const xs = Array.from({ length: 200 }, () => Math.exp(zf())), q = U._summarise(xs, "S1"), X = [q.min, q.median, q.max]; hit += Math.abs(K.luoMean(X, 200, "S1") - tru) <= 1.959963984540054 * K.wanSD(X, 200, "S1") / Math.sqrt(200); }
const jsCov = hit / JR;
(async () => {
  const base = process.env.ALM_BASE_URL || "http://localhost:8105", b = await chromium.launch(), pg = await b.newPage();
  await pg.goto(base + "/analyse-my-data/index.html");
  const script = "n <- 200; mn <- 0.05; md <- 1.1; mx <- 31; loc <- " + fit.location + "; scl <- " + fit.scale + "; lam <- " + fit.shape + "; js_se <- " + p.seConverted + "; js_mc <- " + p.seMCError + "; js_cov <- " + jsCov + "; js_R <- " + JR + "\n" + fs.readFileSync(path.join(__dirname, "uncertainty-r-check.R"), "utf8");
  const r = await pg.evaluate(async sc => window.AlmWebR ? await window.AlmWebR.runR({ script: sc, packages: [] }) : { ok: false, error: "no AlmWebR on this page" }, script);
  await b.close();
  console.log(r.ok ? r.stdout : r.error);
  assert.ok(r.ok, r.error); assert.match(r.stdout.trim().split(/\r?\n/).pop(), /^MATCH 2\/2$/);
})();
