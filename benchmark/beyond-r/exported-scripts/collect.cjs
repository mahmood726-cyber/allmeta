/* node collect.cjs --base http://localhost:8219 [--only app,app]
 * Opens each app that can export an R script, uses its built-in example, presses every export button and saves the file the browser received,
 * byte for byte, to collected/<app>/<file>. No R runs here. Writes collected/index.json with the buttons pressed. */
const fs = require("fs"), path = require("path"), B = require("../parity-claim/browser.cjs"), { derive, looksLikeRScript } = require("./lib.cjs");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg("base", "http://localhost:8219").replace(/\/$/, ""), ONLY = arg("only", "").split(",").filter(Boolean);
const OUT = path.join(process.env.OUT_DIR || __dirname, "collected"), IDX = path.join(OUT, "index.json"); fs.mkdirSync(OUT, { recursive: true });
const cfgs = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(__dirname, "..", "parity-claim", "pages.json"), "utf8")).pages.map(p => [p.html.split("/")[0], p]));
const HTML = { "IPD-Meta-Pro": "IPD-Meta-Pro/ipd-meta-pro.html", "nma-pro-v2": "nma-pro-v2/nma-pro-v8.0.html", dosehtml: "dosehtml/dose-response-pro.html" };
const EXPORT = /\bR\b[^a-z]*(script|code|analysis|check)|\.R\b|(download|export|copy)[^.]*\bR\b/i, IDS = /rscript|r-script|download-r|export-r|dl-r$|btn-r$|copy-r$|plus-r|rcheck-dl|umrs|csx-r/i;
const NOT = /verify in r|validate|run in r|RIS|report|csv/i, SAFE = /clear|reset|delete|remove|verify|webr|export|download|copy|benchmark|valid|\bR\b/i;
(async () => {
  const apps = {}; for (const s of derive(path.join(__dirname, "..", "..", ".."))) (apps[s.app] = apps[s.app] || []).push(s.file);
  const idx = fs.existsSync(IDX) ? JSON.parse(fs.readFileSync(IDX, "utf8")) : {}, browser = await B.launch();
  try {
    for (const [app, expected] of Object.entries(apps)) {
      if (ONLY.length ? !ONLY.includes(app) : idx[app]) continue;
      const cfg = cfgs[app] || {}, html = cfg.html || HTML[app] || app + "/index.html", rec = idx[app] = { html, expected, pressed: [], files: [], errors: [] }; let o;
      try {
        o = await B.open(browser, BASE, html); const { p, ctx } = o; p.setDefaultTimeout(20000); p.on("dialog", d => d.accept().catch(() => {}));
        await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
        let last = null; p.on("download", d => { last = d; });
        const buttons = () => p.evaluate(() => [...document.querySelectorAll("button,a[role=button],a[download]")].map((b, i) => { b.dataset.xi = i; return { i, id: b.id, text: b.textContent.trim().replace(/\s+/g, " ").slice(0, 90), disabled: !!b.disabled }; }));
        const dom = i => p.evaluate(i => document.querySelector(`[data-xi="${i}"]`).click(), i);
        const press = async (re, all) => { for (const b of await buttons()) if (re.test(b.text) && !b.disabled && !SAFE.test(b.text)) { await dom(b.i); rec.pressed.push(b.text); await p.waitForTimeout(1500); if (!all) return; } };
        // the browser may never answer a clipboard request from an unfocused page, so give it two seconds
        const clip = how => p.evaluate(how => Promise.race([(how === "write" ? navigator.clipboard.writeText("").then(() => "") : navigator.clipboard.readText()).catch(() => ""), new Promise(ok => setTimeout(() => ok(""), 2000))]), how);
        const seen = new Set(), complete = () => expected.every(f => rec.files.some(x => x.file === f));
        const sweep = async () => {
          for (const b of await buttons()) {
            if (!(EXPORT.test(b.text) || IDS.test(b.id)) || NOT.test(b.text) || b.disabled || seen.has(b.id + b.text)) continue;
            last = null; await clip("write"); await dom(b.i);
            for (let w = 0; w < 24 && !last; w++) await p.waitForTimeout(250);
            let name, text, via = "download";
            if (last) { name = last.suggestedFilename(); text = fs.readFileSync(await last.path()); }
            else { text = Buffer.from(await clip("read")); name = app + "-copied-" + (b.id || "script") + ".R"; via = "clipboard"; }
            if (!text.length || !/\.r$/i.test(name) || !looksLikeRScript(text.toString("utf8"))) continue;
            seen.add(b.id + b.text); fs.mkdirSync(path.join(OUT, app), { recursive: true }); fs.writeFileSync(path.join(OUT, app, name), text);
            if (!rec.files.some(f => f.file === name)) rec.files.push({ file: name, button: b.text, id: b.id, via, bytes: text.length });
          }
        };
        if (cfg.steps) await B.steps(p, cfg.steps);
        await sweep();                                                     // what the page offers after its usual steps
        if (!complete()) {                                                 // then load an example and run whatever is not yet available
          if (!cfg.steps) await press(/example|demo|sample/i, false);
          await press(/^\W*(run|analy[sz]e|compute|calculate|fit|pool|estimate)\b/i, true);
          await p.waitForTimeout(4000); await sweep();
        }
        rec.missing = expected.filter(f => !rec.files.some(x => x.file === f)); rec.pageErrors = o.errors;
      } catch (e) { rec.errors.push(String(e).slice(0, 250)); }
      finally { if (o) await o.ctx.close(); }
      fs.writeFileSync(IDX, JSON.stringify(idx, null, 1));
      console.log(app, rec.files.map(f => f.file).join(","), rec.missing && rec.missing.length ? "MISSING " + rec.missing.join(",") : "", rec.errors.join(" "));
    }
  } finally { await browser.close(); }
})();
