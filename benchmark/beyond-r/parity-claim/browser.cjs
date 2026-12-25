/* Shared by the runners: open a page, take the user's steps, press the R check, read the page's own status element.
 * Playwright is not a dependency of the site: point PW_PACKAGE at a playwright(-core) package folder. PW_CHANNEL=msedge|chrome picks a browser. */
const os = require("os");
const { classify } = require("./parse.cjs");
const pw = () => require(process.env.PW_PACKAGE || "playwright");
const launch = () => pw().chromium.launch({ headless: true, ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}) });
const cpu = () => os.cpus().reduce((s, c) => { const t = Object.values(c.times).reduce((a, b) => a + b, 0); return { idle: s.idle + c.times.idle, all: s.all + t }; }, { idle: 0, all: 0 });
const busy = (a, b) => b.all === a.all ? null : Math.round(100 * (1 - (b.idle - a.idle) / (b.all - a.all)));

// Runs in the page before any page script: records every script sent to R and what R returned. window.__tap (if set) may rewrite a request.
function hook() {
  let W; window.__rcalls = [];
  Object.defineProperty(window, "AlmWebR", { configurable: true, get: () => W, set(v) {
    if (v && typeof v.runR === "function" && !v.__hooked) {
      const orig = v.runR;
      v.runR = function (o) {
        const q = window.__tap ? window.__tap(o) : o, rec = { script: q.script, packages: q.packages || [], t0: performance.now() };
        window.__rcalls.push(rec);
        if (window.__dry) return Promise.resolve({ ok: false, error: "script captured only, R not started" });
        return Promise.resolve(orig.call(this, q)).then(r => { rec.ms = performance.now() - rec.t0; rec.ok = r.ok; rec.error = r.error; rec.stdout = r.stdout; rec.versions = r.versions; return r; });
      };
      v.__hooked = true;
    }
    W = v;
  } });
}
async function open(browser, base, html, init) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  if (init) await init(ctx);
  await ctx.addInitScript(hook);
  const p = await ctx.newPage(), errors = []; p.on("pageerror", e => errors.push(String(e).slice(0, 200)));
  await p.goto(base + "/" + html, { timeout: 90000, waitUntil: "load" }); await p.waitForTimeout(1500);
  return { ctx, p, errors };
}
// One step = one user action. A control on a hidden tab is pressed through the DOM and marked, so hidden navigation is not passed off as visible clicks.
async function press(p, sel) {
  const l = p.locator(sel).first(); await l.waitFor({ state: "attached", timeout: 20000 });
  if (await l.isVisible()) { try { await l.click({ timeout: 10000 }); return { hidden: false }; } catch (e) { /* covered by an overlay: press through the DOM */ } }
  await l.evaluate(e => e.click()); return { hidden: true };
}
async function steps(p, list) {
  let actions = 0, hidden = 0;
  for (const s of list || []) {
    if (s.until) { await p.locator(s.until).first().waitFor({ state: "visible", timeout: 900000 }); continue; }   // waiting is not a user action
    if (s.click) { const r = await press(p, s.click); if (r.hidden) hidden++; }
    else if (s.select) await p.selectOption(s.select[0], s.select[1]);
    else if (s.fill) await p.fill(s.fill[0], s.fill[1]);
    actions++; await p.waitForTimeout(s.wait || 700);
  }
  return { actions, hidden };
}
const checks = (p, cfg) => cfg.kind === "validate" ? p.getByRole("button", { name: cfg.button, exact: true }) : typeof cfg.check === "object" ? p.getByRole("button", { name: new RegExp(cfg.check.role) }) : p.locator(cfg.check);
// text of the status element(s) that belong to check number i
const statusText = (p, cfg, i) => p.evaluate(([cfg, i]) => {
  if (cfg.kind === "validate") {
    const b = [...document.querySelectorAll("button")].filter(x => x.textContent.trim() === cfg.button)[i], host = b && b.closest("div").parentElement;
    const s = host && host.querySelector("[role=status]"); return s ? s.textContent : "";
  }
  return cfg.status.map(q => document.querySelector(q)).filter(Boolean).map(e => e.innerText || e.textContent || "").join("\n");
}, [cfg, i]);
async function pressCheck(p, cfg, i, timeout) {
  // A verdict left over from an earlier run (some pages check reference data by themselves) must not be read as the answer to this press:
  // it counts only after the page has written to its status element again.
  if (cfg.status) await p.evaluate(q => {
    window.__wrote = false; if (window.__obs) window.__obs.disconnect();
    window.__obs = new MutationObserver(ms => { if (ms.some(m => q.some(s => { const e = document.querySelector(s); return e && (e === m.target || e.contains(m.target)); }))) window.__wrote = true; });
    window.__obs.observe(document.documentElement, { subtree: true, childList: true, characterData: true });
  }, cfg.status);
  const l = checks(p, cfg).nth(i), before = cpu(), t0 = Date.now();
  if (await l.isVisible()) { try { await l.click({ timeout: 10000 }); } catch (e) { await l.evaluate(x => x.click()); } } else await l.evaluate(e => e.click());   // covered or on a hidden tab: press through the DOM
  let text = "", state = "no-verdict";
  while (Date.now() - t0 < timeout) {
    await p.waitForTimeout(250); if (cfg.status && !await p.evaluate(() => window.__wrote)) continue;
    text = await statusText(p, cfg, i); state = classify(text);
    if (state !== "no-verdict") break;
  }
  return { state: state === "no-verdict" ? "timeout" : state, seconds: Math.round((Date.now() - t0) / 100) / 10, cpuBusy: busy(before, cpu()), verdict: text.trim().replace(/\s+/g, " ").slice(0, 400) };
}
const domRows = (p, cfg, i) => p.evaluate(([cfg, i]) => {
  if (cfg.kind !== "validate") return [];
  const b = [...document.querySelectorAll("button")].filter(x => x.textContent.trim() === cfg.button)[i], host = b.closest("div").parentElement;
  return [...host.querySelectorAll("tbody tr")].map(tr => [...tr.children].map(td => td.textContent));
}, [cfg, i]);
module.exports = { launch, open, steps, checks, pressCheck, domRows, statusText, cpu, busy };
