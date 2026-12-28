// Browser smoke for the prediction-interval fixes (docs/pi-audit, branch new/pi-fixes).
// Each touched page is opened on its built-in example; the test reads the displayed 95% prediction interval
// (two finite numbers) and fails on any console error or uncaught page error. The Pairwise Pro builds are
// checked for the t(k-1) default of predictionInterval_Standard in the loaded page.
//   npx playwright test -c tests/playwright/pi-fixes.config.mjs --project=chromium   (then firefox, webkit)
import { test, expect } from "./offline-fixture.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PAIR = /-?\d+\.\d+\D{1,14}-?\d+\.\d+/;
// The CSP frame-ancestors / X-Frame-Options meta warnings are browser notices about the meta tag, not page errors.
const NOTICE = [/frame-ancestors'? (is )?ignored when delivered via (a <meta>|an HTML meta)/i, /X-Frame-Options may only be set via an HTTP header/i];
// A request for a top-level folder that is not in this (sparse) checkout is a checkout artefact, not a page error.
const outsideCheckout = (u) => {
  try { const seg = decodeURIComponent(new URL(u).pathname).split("/").filter(Boolean)[0]; return !!seg && !fs.existsSync(path.join(ROOT, seg)); }
  catch (e) { return false; }
};

// In-page readers (run in the page). col: the cells under the first table header containing h.
function readCol(h) {
  for (const t of document.querySelectorAll("table")) {
    const ths = [...t.querySelectorAll("tr")].find((r) => r.querySelector("th"));
    if (!ths) continue;
    const idx = [...ths.children].findIndex((c) => c.textContent.includes(h));
    if (idx < 0) continue;
    return [...t.querySelectorAll("tbody tr, tr")].filter((r) => r !== ths && r.children.length > idx)
      .map((r) => r.children[idx].innerText).join(" | ");
  }
  return "";
}
function readAfter(label) {
  // innerText applies CSS text-transform (stat-card labels are upper-cased), so match case-insensitively
  const txt = document.body.innerText, i = txt.toLowerCase().indexOf(label.toLowerCase());
  return i < 0 ? "" : txt.slice(i + label.length, i + label.length + 220);
}

const click = (sel) => async (p) => { await p.locator(sel).first().click(); };
const seq = (...fs_) => async (p) => { for (const f of fs_) await f(p); };
const PAGES = [
  { app: "inspect-sr", url: "/inspect-sr/index.html", col: "95% prediction interval",
    prep: async (p) => {
      await p.fill("#eff-est", "0.20"); await p.fill("#eff-se", "0.10");
      await p.click("#btn-add"); await p.fill("#eff-est", "0.55"); await p.fill("#eff-se", "0.15");
    } },
  { app: "quantile-ma", url: "/quantile-ma/index.html", col: "95% prediction interval", prep: seq(click("#btn-example"), click("#btn-run")) },
  { app: "registry-pubbias", url: "/registry-pubbias/index.html", after: "Published 95% PI", prep: seq(click("#btn-example"), click("#btn-run")) },
  { app: "webr-validator", url: "/webr-validator/index.html", after: "pi_lb", re: /^\s*-?\d+\.\d+[\s\S]{0,40}pi_ub\s*-?\d+\.\d+/, prep: click("#btn-example") },
  { app: "copas", url: "/copas/index.html", after: "Unadjusted random-effects 95% prediction interval", prep: click("#btn-run") },
  { app: "spec-collapse", url: "/spec-collapse/index.html", col: "95% PI (t, k", prep: seq(click("#btn-example"), click("#btn-run")) },
  { app: "fragility", url: "/fragility/index.html", after: "95% prediction interval (t, k", prep: seq(click("#btn-example"), click("#btn-run")) },
  { app: "cross-design", url: "/cross-design/index.html", col: "95% PI" },
  { app: "cross-network", url: "/cross-network/index.html", col: "Anchor 95% PI" },
  { app: "living-rob-pool", url: "/living-rob-pool/index.html", col: "95% PI" },
  { app: "personalised-te", url: "/personalised-te/index.html", after: "95% PI (new subgroup)" },
  { app: "influence", url: "/influence/index.html", after: "95% PI lower (t, k", re: /-?\d+\.\d+[\s\S]{0,60}95% PI upper[\s\S]{0,30}?-?\d+\.\d+/i },
  { app: "limit-ma", url: "/limit-ma/index.html", after: "Random effects (DL) 95% prediction interval:" },
  { app: "pubbias-tests", url: "/pubbias-tests/index.html", after: "Trim-and-fill adjusted 95% prediction interval:" },
  { app: "multiplicative-ma", url: "/multiplicative-ma/index.html", after: "95% prediction interval", prep: click("#btn-example") },
  { app: "rare-events-glmm", url: "/rare-events-glmm/index.html", after: "95% PI (OR; t, k" },
  // The PI is on the subgroup view's overall pool; the cumulative view's summary cards are a frozen R-replay contract.
  { app: "cumulative-subgroup", url: "/cumulative-subgroup/index.html", after: "95% prediction interval",
    prep: seq(click("#btn-example"), async (p) => { await p.selectOption("#f-view", "subgroup"); }) },
  { app: "living-meta", url: "/living-meta/living-meta-complete.html#/project/demo/analysis", after: "95% prediction interval (t, k",
    prep: async (p) => { await p.getByRole("button", { name: "Run Analysis" }).click(); } },
];

function watch(page) {
  const errors = [], ignored = [];
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const text = m.text(), loc = (m.location() && m.location().url) || "";
    if (NOTICE.some((re) => re.test(text))) return;
    const urls = [loc, ...(text.match(/https?:\/\/[^\s'")]+/g) || [])];
    if (urls.some((u) => u && outsideCheckout(u))) { ignored.push(text); return; }
    errors.push(text + (loc ? " @ " + loc : ""));
  });
  page.on("pageerror", (e) => errors.push("pageerror: " + String(e && e.message || e)));
  return { errors, ignored };
}

for (const P of PAGES) {
  test(`${P.app}: 95% prediction interval shown on the built-in example, no console errors`, async ({ page }) => {
    const w = watch(page);
    await page.goto(P.url, { waitUntil: "load" });
    if (P.prep) await P.prep(page);
    let shown = "";
    await expect.poll(async () => {
      shown = P.col ? await page.evaluate(readCol, P.col) : await page.evaluate(readAfter, P.after);
      return (P.re || PAIR).test(shown);
    }, { message: `${P.app}: no PI under "${P.col || P.after}"`, timeout: 120_000 }).toBe(true);
    console.log(`${P.app}: PI text ${JSON.stringify(shown.slice(0, 90))}${w.ignored.length ? `; ${w.ignored.length} console error(s) from folders outside this checkout ignored` : ""}`);
    expect(w.errors, w.errors.join("\n")).toEqual([]);
  });
}

const PAIRWISE = ["TruthCert-PairwisePro-v1.0-dist.html", "TruthCert-PairwisePro-v1.0-min.html",
  "TruthCert-PairwisePro-v1.0-optimized.html", "pairwise-pro-v2_2_evalue (5).html"];
for (const f of PAIRWISE) {
  test(`Pairwiseai/${f}: predictionInterval_Standard defaults to t(k-1), none for k = 1, no page errors`, async ({ page }) => {
    const w = watch(page);
    await page.goto("/Pairwiseai/" + encodeURIComponent(f), { waitUntil: "load" });
    const r = await page.evaluate(() => {
      if (typeof predictionInterval_Standard !== "function") return null;
      const a = predictionInterval_Standard(0.2, 0.1, 0.05, 10), b = predictionInterval_Standard(0.2, 0.1, 0.05, 1);
      return { df10: a.df, finite1: Number.isFinite(b.lower), q: (a.upper - a.lower) / (2 * Math.sqrt(0.06)), pageQt9: qt(0.975, 9), lo: a.lower, hi: a.upper };
    });
    expect(r, "predictionInterval_Standard not found in the page").not.toBeNull();
    expect(r.df10).toBe(9);
    // The PI uses t with k-1 df and the page's own t quantile, which must be R's: qt(.975, 9) = 2.2621571627982049.
    // -optimized and pairwise-pro-v2_2 returned 2.4906 here (24.006 for df = 1) until fix/pairwise-pro-qt
    // (Pairwiseai/QT_FIX_PROTOCOL.md); this test compared the PI with the page's own qt() and so hid it
    // (Codex/agy review of #808).
    expect(Math.abs(r.q - r.pageQt9)).toBeLessThan(1e-9);
    expect(Math.abs(r.pageQt9 - 2.2621571627982049)).toBeLessThan(1e-9);
    // R: 0.2 -/+ qt(.975, 9) * sqrt(0.05 + 0.1^2)
    expect(Math.abs(r.lo - (-0.35411307668376985))).toBeLessThan(1e-9);
    expect(Math.abs(r.hi - 0.75411307668376981)).toBeLessThan(1e-9);
    console.log(`${f}: df ${r.df10}, page qt(.975, 9) = ${r.pageQt9}`);
    expect(r.finite1).toBe(false);
    // page errors only: these legacy monoliths log their own non-fatal console messages, which are not part of this change
    expect(w.errors.filter((e) => e.startsWith("pageerror")), w.errors.join("\n")).toEqual([]);
  });
}
