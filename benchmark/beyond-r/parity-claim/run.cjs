/* node run.cjs --base http://localhost:8219 [--only page,page] [--timeout 300] [--fresh]
 * One page at a time. Saves after every page to raw/<page>.json (not committed), so a stopped run continues where it was;
 * then `node report.cjs` writes results.json and RESULTS.md. */
const fs = require("fs"), path = require("path"), B = require("./browser.cjs");
const { fromStdout, fromTable, fromGrid, recheck } = require("./parse.cjs");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg("base", "http://localhost:8219").replace(/\/$/, ""), ONLY = arg("only", "").split(",").filter(Boolean), TMO = +arg("timeout", 300) * 1000, FRESH = process.argv.includes("--fresh");
const DRY = process.argv.includes("--scripts-only");          // capture each page's R script without starting R
const RAW = path.join(__dirname, DRY ? "raw-scripts" : "raw"); fs.mkdirSync(RAW, { recursive: true });
const id = html => html.replace(/\/index\.html$/, "").replace(/[/\\]/g, "__");
(async () => {
  const { pages } = JSON.parse(fs.readFileSync(path.join(__dirname, "pages.json"), "utf8")), browser = await B.launch();
  try {
    for (const cfg of pages) {
      const name = id(cfg.html), file = path.join(RAW, name + ".json");
      if (ONLY.length ? !ONLY.includes(name) : fs.existsSync(file) && !FRESH) continue;
      const rec = { page: name, html: cfg.html, ranAt: new Date().toISOString(), note: cfg.note, checks: [] }; let o;
      try {
        o = await B.open(browser, BASE, cfg.html, DRY ? c => c.addInitScript(() => { window.__dry = true; }) : null); const { p } = o;
        rec.setup = await B.steps(p, cfg.steps);
        const found = await B.checks(p, cfg).count(), n = cfg.kind === "validate" ? found : Math.min(1, found);
        if (!n) rec.checks.push({ state: "not-run", verdict: "the check button is not on the page" });
        for (let i = 0; i < n; i++) {
          const l = B.checks(p, cfg).nth(i);
          for (let w = 0; w < 60 && await l.isDisabled(); w++) await p.waitForTimeout(500);
          if (await l.isDisabled()) { rec.checks.push({ state: "not-run", verdict: "the check button is disabled with the built-in example" }); continue; }
          const from = await p.evaluate(() => window.__rcalls.length);
          const r = await B.pressCheck(p, cfg, i, TMO);
          const calls = await p.evaluate(k => window.__rcalls.slice(k), from);
          r.rows = cfg.kind === "validate" ? fromTable(await B.domRows(p, cfg, i)) : calls.flatMap(c => fromStdout(c.stdout));
          if (cfg.kind === "compare-table") {
            r.grids = await p.evaluate(q => [...new Set(q.map(s => document.querySelector(s)).filter(Boolean).flatMap(e => [...e.querySelectorAll("table")]))].map(t => { const c = [...t.rows].map(tr => [...tr.cells].map(x => x.textContent)); return { head: c[0] || [], rows: c.slice(1) }; }), [...cfg.status, "#compare-host", "#webrResults", ...(cfg.tables || [])]);
            // one page lays its table out with plain boxes: header boxes first, then the cells in order
            r.grids.push(...await p.evaluate(() => { const h = [...document.querySelectorAll("#compare-host .head")]; if (!h.length) return []; const c = [...h[0].parentElement.children].map(x => x.textContent), n = h.length, rows = []; for (let i = n; i + n <= c.length; i += n) rows.push(c.slice(i, i + n)); return [{ head: c.slice(0, n), rows }]; }));
            r.rows = r.rows.concat(r.grids.flatMap(fromGrid));
          }
          if (cfg.kind === "compare-table") r.text = await p.evaluate(q => q.map(s => document.querySelector(s)).filter(Boolean).map(e => e.innerText).join("\n").slice(0, 8000), [...cfg.status, "#compare-host", "#webrResults"]);
          r.greenButFails = recheck(r.state, r.rows); r.calls = calls; rec.checks.push(r);
        }
        rec.pageErrors = o.errors;
      } catch (e) { rec.checks.push({ state: "not-run", verdict: "runner error: " + String(e).slice(0, 250) }); }
      finally { if (o) await o.ctx.close(); }
      fs.writeFileSync(file, JSON.stringify(rec, null, 1));
      console.log(name, rec.checks.map(c => `${c.state} ${c.seconds ?? "-"}s cpu${c.cpuBusy ?? "-"} rows=${c.rows ? c.rows.length : 0} | ${c.verdict.slice(0, 110)}`).join(" || "));
    }
  } finally { await browser.close(); }
})();
