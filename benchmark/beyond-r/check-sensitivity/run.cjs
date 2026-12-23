/* node run.cjs --base http://localhost:8219 [--only page,page] [--want 6] [--tries 30] [--fresh]
 * Plants known errors in the page AT RUN TIME (changed copies of its files are served to this browser only; no shipped file is touched)
 * and records whether the page's own R check notices. Saves after every page to raw/<page>.json, so a stopped run continues.
 *
 * Real webR, started once: every page's request to R is answered by one hidden host page that loads the site's own shared/webr-runner.js.
 * Part A, reported values: one page value at a time is moved by a multiple of its tolerance.
 * Part B, engine: one operator, constant or function in the page's executed calculation code is changed, then the page is used normally.
 * Part C, nothing planted: the untouched page is checked again (R really re-runs; no answer is reused). */
const fs = require("fs"), path = require("path");
const P = require("./plant.cjs"), B = require("../parity-claim/browser.cjs"), { fromStdout, fromTable, fromGrid } = require("../parity-claim/parse.cjs");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg("base", "http://localhost:8219").replace(/\/$/, ""), ONLY = arg("only", "").split(",").filter(Boolean), WANT = +arg("want", 6), TRIES = +arg("tries", 30), FRESH = process.argv.includes("--fresh");
const SIZES = [0.5, 2, 10, 1000], QUANTITIES = 3, CLEAN = 2, TMO = 300000;
const RAW = path.join(process.env.OUT_DIR || __dirname, "raw"); fs.mkdirSync(RAW, { recursive: true });
const id = html => html.replace(/\/index\.html$/, "").replace(/[/\\]/g, "__");
// The check itself, the R runner, and code that only draws or stores things: not the calculation under test.
const NOT_ENGINE = /r-?verify|r-?check|alm-validate|webr|validat|adapter|build-?info|theme|toast|sw\.js|service|plot|chart|export|bus|nav|a11y|report|print|share|audit|d3|plotly|\/r-shiny\//i;

function pageHook() {
  let W;
  Object.defineProperty(window, "AlmWebR", { configurable: true, get: () => W, set(v) {
    if (v && !v.__fwd) for (const fn of ["runR", "runMetafor"]) if (typeof v[fn] === "function") v[fn] = async o => {
      const { onStatus, ...plain } = o || {}; if (onStatus) onStatus("Running R...");
      return JSON.parse(await window.__askR(fn, JSON.stringify(plain)));
    };
    if (v) v.__fwd = true; W = v;
  } });
}
async function host(browser) {
  const ctx = await browser.newContext(), p = await ctx.newPage();
  await p.route("**/__host.html", r => r.fulfill({ contentType: "text/html", body: "<!doctype html><script src='shared/webr-runner.js'></script>" }));
  await p.goto(BASE + "/__host.html");
  const memo = new Map();
  return { async ask(fn, json, fresh) {
    const key = fn + json; if (!fresh && memo.has(key)) return memo.get(key);
    const out = await p.evaluate(async ([fn, json]) => JSON.stringify(await window.AlmWebR[fn](JSON.parse(json))), [fn, json]);
    if (JSON.parse(out).ok) memo.set(key, out); return out;
  } };
}
// Every number the page shows, outside drawings and outside the check panel. Hidden tabs count: the reader can open them.
const display = (p, cfg) => p.evaluate(cfg => {
  const skip = new Set();
  if (cfg.kind === "validate") for (const b of document.querySelectorAll("button")) if (b.textContent.trim() === cfg.button) skip.add(b.closest("div").parentElement);
  const near = q => { const e = document.querySelector(q); if (e) skip.add(e.closest("section,fieldset,details") && (e.closest("section,fieldset,details").textContent.length < 6000) ? e.closest("section,fieldset,details") : e); };
  if (cfg.kind !== "validate") { cfg.status.forEach(near); if (typeof cfg.check === "string") near(cfg.check); }
  const out = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: n => n.nodeType === 1 ? (skip.has(n) || /^(svg|script|style|textarea|select|noscript|canvas)$/i.test(n.tagName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP) : NodeFilter.FILTER_ACCEPT });
  while (w.nextNode()) { const t = w.currentNode.nodeValue.trim(); if (t) out.push(t); }
  return out.join("\n");
}, cfg);

async function session(browser, H, cfg, { mutant, plant, fresh, coverage } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
  const S = { ctx, calls: [], errors: [], mutated: false };
  await ctx.addInitScript(pageHook);
  await ctx.exposeFunction("__askR", async (fn, json) => {
    const q = JSON.parse(json), c = { fn, script: q.script || json };
    if (S.plant && S.plant.script) q.script = S.plant.script(q.script);
    let out = await H.ask(fn, JSON.stringify(q), S.fresh); c.answer = out;
    if (S.plant && S.plant.answer) out = S.plant.answer(out);
    S.calls.push(c); return out;
  });
  S.fresh = fresh; S.plant = plant;
  if (mutant) await ctx.route(u => u.href.split(/[?#]/)[0] === mutant.url, async r => { const a = await r.fetch(), t = await a.text(); if (P.hash(t) !== mutant.fileHash) throw new Error("file changed under the run"); S.mutated = true; await r.fulfill({ response: a, body: P.apply(t, mutant) }); });
  const p = S.p = await ctx.newPage(); p.on("pageerror", e => S.errors.push(String(e).slice(0, 200))); p.on("dialog", d => d.accept().catch(() => {}));
  if (coverage) await p.coverage.startJSCoverage();
  await p.goto(BASE + "/" + cfg.html, { timeout: 120000 }); await p.waitForTimeout(1200); await B.steps(p, cfg.steps); await p.waitForTimeout(800);
  if (coverage) S.coverage = await p.coverage.stopJSCoverage();
  S.text = await display(p, cfg);
  S.check = async i => {
    const l = B.checks(p, cfg).nth(i); if (!await l.count()) return { state: "not-run", verdict: "no check button" };
    for (let w = 0; w < 40 && await l.isDisabled(); w++) await p.waitForTimeout(250);
    if (await l.isDisabled()) return { state: "not-run", verdict: "check button disabled" };
    const n = S.calls.length, r = await B.pressCheck(p, cfg, i, TMO); r.calls = S.calls.slice(n);
    r.rows = cfg.kind === "validate" ? fromTable(await B.domRows(p, cfg, i)) : r.calls.flatMap(c => fromStdout((JSON.parse(c.answer) || {}).stdout));
    return r;
  };
  // every panel of the page is pressed: the page is caught when any panel says so
  S.checkAll = async () => {
    const n = cfg.kind === "validate" ? await B.checks(p, cfg).count() : 1, all = []; for (let i = 0; i < Math.max(1, n); i++) all.push(await S.check(i));
    const st = all.map(r => r.state), state = st.includes("disagree") ? "disagree" : st.every(s => s === "agree" || s === "amber") ? (st.includes("amber") ? "amber" : "agree") : st.find(s => s !== "agree" && s !== "amber");
    return { state, all };
  };
  return S;
}
const slim = r => ({ state: r.state, verdicts: r.all.map(x => x.verdict.slice(0, 160)) });

function mutants(coverage, html) {
  const pool = [];
  for (const e of coverage) {
    const url = e.url.split(/[?#]/)[0]; if (!url.startsWith(BASE) || !e.source) continue;
    const rel = url.slice(BASE.length + 1), inline = rel === html;
    if (!inline && NOT_ENGINE.test(rel.replace(/^[^/]+\//, ""))) continue;
    // executed character ranges: V8 block coverage, inner blocks override outer ones
    const hit = new Uint8Array(e.source.length); for (const f of e.functions) for (const r of f.ranges) hit.fill(r.count > 0 ? 1 : 0, r.startOffset, r.endOffset);
    const at = inline ? null : 0;
    for (const m of P.sites(e.source)) if (hit[m.pos]) pool.push({ ...m, url, rel, inline, src: e.source, line: e.source.slice(0, m.pos).split("\n").length, context: e.source.slice(Math.max(0, m.pos - 45), m.pos + 45).replace(/\s+/g, " "), at });
  }
  return pool;
}
async function valuePlants(browser, H, cfg, rec, base, R) {
  const S = await session(browser, H, cfg);
  try {
    const clean = await S.checkAll(); if (clean.state !== "agree" && clean.state !== "amber") return;
    for (let i = 0; i < clean.all.length; i++) {
      const first = clean.all[i], script = first.calls.map(c => c.script).join("\n"), cand = [];
      for (const row of first.rows) {
        const tol = P.toleranceOf(row, script); if (!Number.isFinite(row.page) || !Number.isFinite(row.r) || !(tol > 0) || Number.isInteger(row.page)) continue;
        let make;
        if (cfg.kind === "validate") make = x => ({ answer: out => { const o = JSON.parse(out); let hits = 0; o.stdout = o.stdout.replace(/^ALMJSON:(.*)$/m, (l, j) => { const v = JSON.parse(j), ks = Object.keys(v).filter(k => typeof v[k] === "number" && Math.abs(v[k] - row.r) <= 1e-9 * Math.abs(row.r)); if (ks.length !== 1) return l; hits = 1; v[ks[0]] -= x; return "ALMJSON:" + JSON.stringify(v); }); return hits ? JSON.stringify(o) : null; } });
        else make = x => { const t = P.plantInScript(script, row.page, row.page + x); return t ? { script: () => t } : null; };
        const probe = make(tol); if (!probe || probe.answer && probe.answer(first.calls[0].answer) === null || probe.script && first.calls.length !== 1) continue;
        cand.push({ row, tol, make });
      }
      for (let k = cand.length - 1; k > 0; k--) { const j = Math.floor(R() * (k + 1)); [cand[k], cand[j]] = [cand[j], cand[k]]; }
      for (const c of cand.slice(0, QUANTITIES)) for (const size of SIZES) {
        S.plant = c.make(size * c.tol); const r = await S.check(i); S.plant = null;
        rec.values.push({ panel: i, quantity: c.row.label, page: c.row.page, tol: c.tol, size, state: r.state, outcome: P.judge(r.state) });
      }
    }
  } finally { await S.ctx.close(); }
}
(async () => {
  const { pages } = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "parity-claim", "pages.json"), "utf8"));
  const browser = await B.launch();
  try {
    const H = await host(browser);
    for (const cfg of pages) {
      const name = id(cfg.html), file = path.join(RAW, name + ".json"); if (ONLY.length ? !ONLY.includes(name) : fs.existsSync(file) && !FRESH) continue;
      const seed = P.hash("check-sensitivity:" + name), R = P.rng(seed), t0 = Date.now(), rec = { page: name, html: cfg.html, seed, ranAt: new Date().toISOString(), clean: [], values: [], engine: [], tally: {} };
      try {
        const a = await session(browser, H, cfg, { coverage: true, fresh: true }), base = await a.checkAll(); rec.clean.push(slim(base)); await a.ctx.close();
        if (base.state !== "agree" && base.state !== "amber" && base.state !== "disagree") { rec.excluded = "the untouched page gives no R verdict here: " + base.all[0].verdict.slice(0, 200); throw null; }
        if (!base.all.some(r => r.calls && r.calls.length)) { rec.excluded = "this page starts its own copy of R, not the shared runner, so the test cannot stand between them"; throw null; }
        let noisy = new Set();
        for (let k = 1; k < 1 + CLEAN; k++) { const b = await session(browser, H, cfg, { fresh: true }); for (const i of P.noisyPositions(a.text, b.text)) noisy.add(i); if (k < 1 + CLEAN) rec.clean.push(slim(await b.checkAll())); await b.ctx.close(); }
        rec.noisyNumbers = noisy.size;
        await valuePlants(browser, H, cfg, rec, base, R);
        const pool = mutants(a.coverage, cfg.html); rec.pool = pool.length; let wrong = 0;
        const files = new Map();
        for (let t = 0; t < TRIES && wrong < WANT && pool.length; t++) {
          const m = pool.splice(Math.floor(R() * pool.length), 1)[0];
          if (!files.has(m.url)) files.set(m.url, await (await fetch(m.url)).text());
          const text = files.get(m.url), off = m.inline ? text.indexOf(m.src) : 0; if (off < 0) { t--; continue; }
          const mm = { ...m, pos: m.pos + off, fileHash: P.hash(text) }; if (text.slice(mm.pos, mm.pos + m.from.length) !== m.from) { t--; continue; }
          const e = { file: m.rel, line: m.line, op: m.op, from: m.from, to: m.to, context: m.context };
          let s;
          try {
            s = await session(browser, H, cfg, { mutant: mm });
            if (!s.mutated) { e.kind = "not-applied"; } else {
              const d = P.compareDisplay(a.text, s.text, noisy); Object.assign(e, d); if (s.errors.length) { e.errors = s.errors.slice(0, 2); if (d.kind === "silent-wrong") e.kind = "visibly-broken"; }
              if (e.kind === "silent-wrong") { const r = await s.checkAll(); Object.assign(e, slim(r)); e.outcome = P.judge(r.state); e.inputChanged = r.all.some((x, i) => cfg.kind === "validate" && x.calls[0] && base.all[i] && base.all[i].calls[0] && x.calls[0].script !== base.all[i].calls[0].script); wrong++; }
            }
          } catch (x) { e.kind = "page-did-not-finish"; e.error = String(x).slice(0, 160); }
          finally { if (s) await s.ctx.close(); }
          rec.engine.push(e); rec.tally[e.kind] = (rec.tally[e.kind] || 0) + 1;
        }
      } catch (e) { if (e) rec.excluded = "runner error: " + String(e).slice(0, 250); }
      rec.seconds = Math.round((Date.now() - t0) / 1000); fs.writeFileSync(file, JSON.stringify(rec, null, 1));
      const c = o => rec.engine.filter(x => x.outcome === o).length;
      console.log(name, rec.seconds + "s", rec.excluded || `clean ${rec.clean.map(x => x.state)} | values ${rec.values.map(v => v.size + ":" + v.outcome[0]).join(" ")} | engine caught ${c("caught")} missed ${c("missed")} blocked ${c("blocked")} ${JSON.stringify(rec.tally)}`);
    }
  } finally { await browser.close(); }
})();
