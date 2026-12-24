/* Parity replay: open each page that offers an in-page R check, press the check in real WebR on the page's
 * built-in example, record the verdict and the time. Not run by CI (it downloads R per page; ~10-60 s each).
 *   node run.cjs [--base http://localhost:8107] [--only page1,page2] [--timeout 240]
 * Needs playwright (NODE_PATH). Writes results.json next to this file; `node report.cjs` makes RESULTS.md. */
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg("base", "http://localhost:8107").replace(/\/+$/, ""), ONLY = arg("only", "") ? arg("only", "").split(",") : null, TMO = +arg("timeout", 240) * 1000;
const VALIDATE = { kind: "validate", name: "Validate this analysis in R" };
// How a user gets a check on each page: clicks counted from page open (loading the built-in example counts as a click if the page does not pre-fill it).
const CFG = [
  ["heterogeneity", VALIDATE], ["pubbias-tests", VALIDATE], ["nma", VALIDATE], ["dta-sroc", VALIDATE], ["gosh", VALIDATE], ["influence", VALIDATE],
  ["limit-ma", VALIDATE], ["meta-regression", VALIDATE], ["mh-peto", VALIDATE], ["multilevel-ma", VALIDATE], ["proportion-ma", VALIDATE],
  ["correlation-ma", VALIDATE], ["cumulative-subgroup", VALIDATE], ["dose-response-ma", VALIDATE], ["nma-inconsistency", VALIDATE],
  ["multivariate-ma", VALIDATE], ["screen", VALIDATE],
  ["bayesian-ma", { kind: "button", sel: "#btn-r-webr", status: "#r-check-status", out: "#r-check-out" }],
  ["bayesian-mcmc", { kind: "button", sel: "#btn-r-webr", status: "#r-check-status", out: "#r-check-out" }],
  ["bma-tau-priors", { kind: "button", sel: "#btn-r-webr", status: "#r-check-status", out: "#r-check-out" }],
  ["robma", { kind: "button", sel: "#btn-r-webr", status: "#r-check-status", out: "#r-check-out" }],
  ["fragility", { kind: "button", sel: "#rcheck-webr", status: "#rcheck-status", out: "#rcheck-out" }],
  ["inspect-sr", { kind: "button", sel: "#rcheck-webr", status: "#rcheck-status", out: "#rcheck-out" }],
  ["rare-events-glmm", { kind: "button", sel: "#rcheck-webr", status: "#rcheck-status", out: "#rcheck-out" }],
  ["rmst-ma", { kind: "button", sel: "#rcheck-webr", status: "#rcheck-status", out: "#rcheck-out" }],
  ["tsa", { kind: "button", sel: "#rcheck-webr", status: "#rcheck-status", out: "#rcheck-out" }],
  ["effect-size-converter", { kind: "button", sel: "#btn-verify-r" }],
  ["evalue", { kind: "button", sel: "#btn-verify-r" }],
  ["median-to-mean", { kind: "button", sel: "#btn-verify-r" }],
  ["analyse-my-data", { kind: "analyse" }],
  // pages whose R check lives on a PR branch rather than main: tried, reported "not on this branch" if the control is absent
];
const VERDICT = /(\d+\/\d+ live R quantities passed[^\n]*|MATCH \d+\/\d+[^\n]*|MISMATCH[^\n]*|WebR failed[^\n]*|WebR error[^\n]*|Validation refused[^\n]*|Nothing to check[^\n]*|not in WebR[^\n]*|is not available[^\n]*|did not load[^\n]*|Analysis changed[^\n]*|[^\n]*cannot run in this browser[^\n]*)/i;
const HELP = /\bn\/n\b|MATCH\s+or\s+MISMATCH|or MISMATCH\./i;

async function bodyVerdict(p, sels) {
  return p.evaluate(([sels, VER, HEL]) => {
    const V = new RegExp(VER, "i"), H = new RegExp(HEL, "i"), texts = [];
    for (const s of sels) { const e = document.querySelector(s); if (e) texts.push(e.innerText || e.textContent || ""); }
    for (const t of texts) for (const l of t.split(/\n/).reverse()) { if (H.test(l) && !/cannot run in this browser/i.test(l)) continue; const m = V.exec(l); if (m) return l.trim().slice(0, 300); }
    return "";
  }, [sels, VERDICT.source, HELP.source]);
}
async function replay(browser, page, cfg) {
  const rec = { page, kind: cfg.kind, clicks: null, seconds: null, verdict: "", status: "", note: cfg.note || "" };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }), p = await ctx.newPage(), errors = [];
  p.on("pageerror", e => errors.push(String(e).slice(0, 160)));
  try {
    await p.goto(`${BASE}/${page}/index.html`, { timeout: 30000 }); await p.waitForTimeout(1500);
    let clicks = 0, loc;
    if (cfg.kind === "analyse") {
      await p.selectOption("#example", "binary-bcg"); clicks++; await p.waitForTimeout(500);
      loc = p.getByRole("button", { name: /Check in R/ }).first();
    } else if (cfg.kind === "validate") loc = p.getByRole("button", { name: cfg.name, exact: true }).first();
    else loc = p.locator(cfg.sel).first();
    if (!(await loc.count())) {
      rec.status = "no-control"; rec.verdict = "control not present on this page";
      if (cfg.kind === "validate") { // say what the validation widget offers instead (e.g. corpus replay only)
        if (page === "multivariate-ma") { try { await p.click("#btn-ex-berkey"); await p.waitForTimeout(2000); } catch (e) {} }
        const w = await p.evaluate(() => { const e = document.getElementById("alm-plus-validate") || document.getElementById("alm-validate"); return e ? e.innerText.replace(/\s+/g, " ").slice(0, 400) : ""; });
        if (w) rec.verdict = "no live R button; widget says: " + w.replace(/^Validation checks /, "").slice(0, 260);
      }
      return rec;
    }
    if (await loc.isDisabled()) { rec.status = "disabled"; rec.verdict = "control disabled with the built-in example"; return rec; }
    const t0 = Date.now(); await loc.click(); clicks++; rec.clicks = clicks;
    const sels = cfg.kind === "validate" ? ["#alm-validate"] : cfg.kind === "analyse" ? ["#rcheck-status", "#rcheck-out"] : [cfg.status, cfg.out, "body"].filter(Boolean);
    let v = "";
    while (Date.now() - t0 < TMO) {
      await p.waitForTimeout(1500);
      v = await bodyVerdict(p, sels);
      if (v && !/Starting|Loading|Running|Preparing/i.test(v)) break;
      v = "";
    }
    rec.seconds = Math.round((Date.now() - t0) / 100) / 10;
    if (!v) { rec.status = "timeout"; rec.verdict = "no verdict within " + TMO / 1000 + " s"; return rec; }
    rec.verdict = v;
    let m;
    if ((m = /(\d+)\/(\d+) live R quantities passed/i.exec(v))) rec.status = m[1] === m[2] ? "match" : "mismatch";
    else if ((m = /^MATCH (\d+)\/(\d+)/i.exec(v)) || (m = /\bMATCH (\d+)\/(\d+)/.exec(v))) rec.status = m[1] === m[2] ? "match" : "mismatch";
    else if (/MISMATCH/i.test(v)) rec.status = "mismatch";
    else if (/cannot run in this browser/i.test(v)) rec.status = "unavailable";
    else rec.status = "refused-or-error";
    if (rec.status === "match" && /PARTIAL|NOT CHECKED|partial:/i.test(rec.verdict + " " + (await p.evaluate(() => document.body.innerText.match(/\d+ more NOT CHECKED[^\n]*/i)?.[0] || "")))) rec.status = "partial-match";
    if (cfg.kind === "validate") { // count FAIL cells to be exact
      rec.failRows = await p.evaluate(() => [...document.querySelectorAll("#alm-validate td")].filter(td => /^FAIL/.test(td.textContent)).length);
    }
  } catch (e) { rec.status = "error"; rec.verdict = String(e).slice(0, 200); }
  finally { if (errors.length) rec.pageErrors = errors.slice(0, 3); await ctx.close(); }
  return rec;
}
(async () => {
  const browser = await chromium.launch(), file = path.join(__dirname, "results.json"), out = ONLY && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")).results : []; // --only merges into an existing results.json
  for (const [page, cfg] of CFG) {
    if (ONLY && !ONLY.includes(page)) continue;
    process.stderr.write(page + " ... ");
    const r = await replay(browser, page, cfg); const at = out.findIndex(x => x.page === page); if (at >= 0) out[at] = r; else out.push(r); process.stderr.write(`${r.status} ${r.seconds ?? ""}s ${r.verdict.slice(0, 80)}\n`);
    fs.writeFileSync(file, JSON.stringify({ base: BASE, ranAt: new Date().toISOString(), results: out }, null, 1));
  }
  await browser.close();
})();
