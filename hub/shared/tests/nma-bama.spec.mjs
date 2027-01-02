// Bias sensitivity (bias-aware) panel on the nma page. Reference numbers: shared/bias-aware-ma.js called directly on the
// example's independent two-arm comparisons (the engine itself is checked against base R in validation/bias-aware-ma/).
import { test, expect } from "@playwright/test";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const B = require("../../../shared/bias-aware-ma.js");

const IGNORABLE = /frame-ancestors|favicon/i;
function watch(page) {
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !IGNORABLE.test(m.text())) errs.push(m.text()); });
  return errs;
}
// the page's example, in the page's own order: treatments Placebo, DrugA, DrugB, DrugC, DrugD (first appearance)
const EX = [["Placebo","DrugA",-0.22,0.12],["Placebo","DrugA",-0.31,0.14],["Placebo","DrugB",-0.15,0.11],["Placebo","DrugB",-0.19,0.10],["Placebo","DrugC",-0.05,0.13],
  ["DrugA","DrugB",0.08,0.13],["DrugA","DrugC",0.18,0.15],["DrugB","DrugC",0.10,0.14],["DrugA","DrugD",-0.06,0.16],["Placebo","DrugD",-0.28,0.13]];

test("nma bias panel: network numbers equal the engine, slider moves the interval, optimistic interval is labelled", async ({ page }) => {
  const errs = watch(page);
  await page.goto("/nma/index.html");
  await page.click("#btn-example"); await page.click("#btn-run");
  await page.waitForSelector("#alm-bama");
  await page.focus("#bm-run"); await page.keyboard.press("Enter");
  await expect(page.locator("#bm-status")).toContainText("Calculated for 10 comparisons among 5 treatments");
  const names = await page.evaluate(() => window.__almBamaLast().names);
  const idx = Object.fromEntries(names.map((t, i) => [t, i]));
  const ref = B.bamaNetwork(EX.map((r) => ({ t1: idx[r[0]], t2: idx[r[1]], y: r[2], se: r[3] })), names.length, {});
  const got = await page.evaluate(() => { const l = window.__almBamaLast(); return { Q: l.res.Q, df: l.res.df, T: l.res.global.T, bmin: l.res.minBiasForCompatibility.exact, bg: l.res.global.maxBiasForSignificance.exact, mx: l.res.contrasts.map((c) => c.maxBiasForSignificance.exact), bTop: l.bTop }; });
  expect(Math.abs(got.Q - ref.Q)).toBeLessThan(1e-9); expect(got.df).toBe(ref.df);
  expect(Math.abs(got.T - ref.global.T)).toBeLessThan(1e-9);
  expect(Math.abs(got.bg - ref.global.maxBiasForSignificance.exact)).toBeLessThan(1e-9);
  got.mx.forEach((m, k) => expect(Math.abs(m - ref.contrasts[k].maxBiasForSignificance.exact)).toBeLessThan(1e-9));
  // slider at the largest value: the contrast with the largest maximum bias is still just significant (interval edge at zero)
  const bmax = Math.max(...ref.contrasts.map((c) => c.maxBiasForSignificance.exact));
  expect(got.bTop).toBeCloseTo(bmax, 9);
  await page.fill("#bm-bnum", "0"); await page.press("#bm-bnum", "Enter"); await page.locator("#bm-bnum").dispatchEvent("change");
  const w0 = await page.locator("#bm-contrasts tbody tr").first().locator("td").nth(3).innerText();
  await page.fill("#bm-bnum", "1"); await page.locator("#bm-bnum").dispatchEvent("change");
  const w1 = await page.locator("#bm-contrasts tbody tr").first().locator("td").nth(3).innerText();
  expect(w0).not.toBe(w1);
  const b1 = await page.evaluate(() => window.__almBamaLast().b); expect(b1).toBe(1);
  const c0 = ref.contrasts[0], at = c0.ciAt(1);
  expect(w1).toBe(at.lo.toFixed(3) + " to " + at.hi.toFixed(3));
  await expect(page.locator("#bm-contrasts")).toContainText("Optimistic interval (not a valid CI)");
  // the sign fits the label: "Placebo vs DrugA" is Placebo minus DrugA, positive here because DrugA is the lower one
  await expect(page.locator("#bm-contrasts caption")).toContainText("first-named minus second-named");
  const signs = await page.evaluate(() => { return [...document.querySelectorAll("#bm-contrasts tbody tr")].map((r) => [r.querySelector("th").textContent, parseFloat(r.querySelector("td").textContent)]).filter(([t]) => /Placebo/.test(t) && /DrugA/.test(t)); });
  expect(signs).toHaveLength(1); expect(/^Placebo vs/.test(signs[0][0]) ? signs[0][1] : -signs[0][1]).toBeGreaterThan(0);
  // a refused b says so, and the message goes once a valid b is given
  await page.fill("#bm-bnum", "-1"); await page.locator("#bm-bnum").dispatchEvent("change");
  await expect(page.locator("#bm-status")).toContainText("must be 0 or more");
  await page.fill("#bm-bnum", "0.5"); await page.locator("#bm-bnum").dispatchEvent("change");
  await expect(page.locator("#bm-status")).toContainText("Calculated for 10 comparisons");
  await expect(page.locator("#alm-bama")).toContainText("sensitivity analysis");
  await expect(page.locator("#bm-global")).toContainText("minimum bias for compatibility");
  expect(errs).toEqual([]);
});

test("nma bias panel: multi-arm trial is refused in one plain sentence and nothing is shown", async ({ page }) => {
  const errs = watch(page);
  await page.goto("/nma/index.html");
  await page.fill("#f-data", ["TRIAL1, Placebo, DrugA, -0.22, 0.12", "TRIAL1, Placebo, DrugB, -0.15, 0.11", "TRIAL1, DrugA, DrugB, 0.07, 0.13", "TRIAL2, Placebo, DrugA, -0.31, 0.14", "TRIAL3, Placebo, DrugB, -0.19, 0.10", "TRIAL4, DrugA, DrugB, 0.08, 0.13"].join("\n"));
  await page.click("#btn-run");
  await page.click("#bm-run");
  await expect(page.locator("#bm-status")).toContainText("multi-arm trials (TRIAL1)");
  await expect(page.locator("#bm-status")).toContainText("nothing was approximated");
  expect(await page.locator("#bm-out table").count()).toBe(0);
  await expect(page.locator("#bm-slider-wrap")).toBeHidden();
  expect(errs).toEqual([]);
});

test("nma bias panel: pairwise view equals the pairwise engine; a loop-free network says the data cannot check bias; stale results are withdrawn", async ({ page }) => {
  const errs = watch(page);
  await page.goto("/nma/index.html");
  await page.click("#btn-example"); await page.click("#btn-run");
  await page.selectOption("#bm-mode", "pairwise"); await page.click("#bm-run");
  await expect(page.locator("#bm-status")).toContainText("comparisons with direct evidence");
  const direct = EX.filter((r) => r[0] === "Placebo" && r[1] === "DrugB");
  const ref = B.bamaPairwise(direct.map((r) => r[2]), direct.map((r) => r[3]));
  const got = await page.evaluate(() => { const l = window.__almBamaLast(); const it = l.items.find((x) => /DrugB/.test(x.label) && /Placebo/.test(x.label)); return { J: it.res.J, est: it.res.estimate, bmax: it.res.maxBiasForSignificance.exact, bmin: it.res.minBiasForCompatibility.exact, n: l.items.length, skipped: l.skipped }; });
  expect(got.J).toBe(2); expect(Math.abs(Math.abs(got.est) - Math.abs(ref.estimate))).toBeLessThan(1e-12);
  expect(Math.abs(got.bmax - ref.maxBiasForSignificance.exact)).toBeLessThan(1e-9);
  expect(Math.abs(got.bmin - ref.minBiasForCompatibility.exact)).toBeLessThan(1e-9);
  expect(got.n).toBe(2); expect(got.skipped).toBe(6);  // six pairs have a single direct study and are left out
  await expect(page.locator("#bm-out")).toContainText("Each comparison is analysed from its own direct studies only");
  // stale results are withdrawn when the data change
  await page.fill("#f-data", "A, X, Y, 0.1, 0.1\nB, X, Z, 0.2, 0.1");
  await expect(page.locator("#bm-status")).toContainText("Inputs changed");
  expect(await page.locator("#bm-out table").count()).toBe(0);
  // a tree has no loop: the model check is not available and the page says why
  await page.selectOption("#bm-mode", "network"); await page.click("#btn-run"); await page.click("#bm-run");
  await expect(page.locator("#bm-status")).toContainText("Calculated for 2 comparisons among 3 treatments");
  await expect(page.locator("#bm-global")).toContainText("no closed loop or repeated comparison");
  // Load example and Reset fill the fields from code: the old result must go then too
  for (const id of ["#btn-example", "#btn-reset"]) {
    await page.click("#btn-example"); await page.click("#btn-run"); await page.click("#bm-run");
    await expect(page.locator("#bm-out table")).toHaveCount(2);
    await page.click(id); await expect(page.locator("#bm-out table")).toHaveCount(0);
  }
  expect(errs).toEqual([]);
});

test("nma bias panel: a larger b typed by hand widens the slider, awkward names work, a very large network is refused in a sentence", async ({ page }) => {
  const errs = watch(page);
  await page.goto("/nma/index.html");
  await page.click("#btn-example"); await page.click("#btn-run"); await page.click("#bm-run");
  await expect(page.locator("#bm-status")).toContainText("Calculated for 10 comparisons");
  await page.fill("#bm-bnum", "bad"); await page.locator("#bm-bnum").dispatchEvent("change");
  await expect(page.locator("#bm-status")).toContainText("not a number");
  await page.fill("#bm-bnum", "50"); await page.locator("#bm-bnum").dispatchEvent("change");
  await expect(page.locator("#bm-status")).not.toContainText("not a number");
  expect(await page.evaluate(() => [Number(document.getElementById("bm-b").max), Number(document.getElementById("bm-b").value), window.__almBamaLast().b])).toEqual([50, 50, 50]);
  // study and treatment names that are also JavaScript property names
  await page.fill("#f-data", "constructor, A, B, 0.1, 0.1\n__proto__, A, toString, 0.2, 0.1\nS3, B, toString, 0.15, 0.1");
  await page.click("#btn-run"); await page.click("#bm-run");
  await expect(page.locator("#bm-status")).toContainText("Calculated for 3 comparisons among 3 treatments");
  // one input event, as a paste gives (fill sends one per line, and the page analyses the data at each)
  const paste = (t) => page.evaluate((v) => { const e = document.getElementById("f-data"); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); }, t);
  const net = (n) => Array.from({ length: n }, (_, j) => `S${j}, T${j % 10}, T${(j + 1 + (j % 3)) % 10}, ${(Math.sin(j) * 0.4).toFixed(3)}, 0.2`).join("\n");
  await paste(net(100)); await page.click("#btn-run"); await page.click("#bm-run");
  await expect(page.locator("#bm-status")).toContainText("Calculated for 100 comparisons among 10 treatments", { timeout: 20000 });
  await paste(net(121)); await page.click("#btn-run"); await page.click("#bm-run");
  await expect(page.locator("#bm-status")).toContainText("This network has 121 comparisons");
  expect(await page.locator("#bm-out table").count()).toBe(0);
  expect(errs).toEqual([]);
});
