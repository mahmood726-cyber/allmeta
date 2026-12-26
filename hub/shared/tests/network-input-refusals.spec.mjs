// Network pages: a row that cannot be read is refused by line, never dropped or shifted, and a refusal clears the last result.
import { test, expect } from "@playwright/test";

async function set(page, path, box, text) {
  await page.goto(path);
  await page.locator(box).fill(text);
  await page.locator("#btn-run").click();
}

test("global inconsistency: a multi-arm design is refused (R decomp.design: p = 0.0036, the page gave 1.000)", async ({ page }) => {
  await set(page, "/nma-global-inconsistency/index.html", "#src", "A, B, -1.5, 0.2, ABC\nA, C, -3.0, 0.2, ABC\nB, C, -1.5, 0.2, ABC\nA, B, -0.2, 0.3, AB\nA, C, -2, 0.3, AC");
  await expect(page.locator("#lr-result")).toContainText("more than one comparison");
  await expect(page.locator("#cmp-body tr")).toHaveCount(0);
  expect(await page.evaluate(() => window._almLastNgi())).toBeNull();
});

test("global inconsistency: B, A is the same comparison as A, B with the sign changed", async ({ page }) => {
  const fit = async (t) => { await set(page, "/nma-global-inconsistency/index.html", "#src", t); return page.evaluate(() => window._almLastNgi()); };
  const a = await fit("A, B, 0.1, 0.1\nA, B, 0.6, 0.1\nA, C, 0.8, 0.1\nB, C, 0.45, 0.1");
  const b = await fit("A, B, 0.1, 0.1\nB, A, -0.6, 0.1\nA, C, 0.8, 0.1\nB, C, 0.45, 0.1");
  const c = await fit("A, B, 0.1, 0.1, AB\nB, A, -0.6, 0.1, BA\nA, C, 0.8, 0.1, AC\nB, C, 0.45, 0.1, Smith 2001");
  expect(c.dDf).toBe(1); expect(c.p).toBeCloseTo(a.p, 10);   // labels do not split a comparison into two designs
  expect(b.dDf).toBe(1); expect(b.dQ).toBeCloseTo(a.dQ, 10); expect(b.p).toBeCloseTo(a.p, 10);
});

test("global inconsistency: a network with no loop is not testable, not consistent", async ({ page }) => {
  await set(page, "/nma-global-inconsistency/index.html", "#src", "A, B, 0.1, 0.1\nA, B, 0.2, 0.1\nA, C, 0.3, 0.1\nA, C, 0.5, 0.1");
  await expect(page.locator("#lr-result")).toContainText("not testable");
  await expect(page.locator("#lr-result")).not.toContainText("no evidence of inconsistency");
});

test("cross-network: with no RCT the naive pool has its own standard error", async ({ page }) => {
  await set(page, "/cross-network/index.html", "#src", "A_vs_B, -0.55, 0.014, obs\nA_vs_B, -0.50, 0.012, obs");
  const x = await page.evaluate(() => window.__almLastCrossNetwork().contrasts.A_vs_B);
  expect(x.mu_synthesis).toBeCloseTo(-0.523077, 5);
  expect(x.se_synthesis).toBeCloseTo(Math.sqrt(1 / (1 / 0.014 + 1 / 0.012)), 8);
});

test("cross-network and cross-design: an unreadable row is refused and the last result is cleared", async ({ page }) => {
  for (const [path, fn] of [["/cross-network/index.html", "__almLastCrossNetwork"], ["/cross-design/index.html", "__almLastCrossDesign"]]) {
    await set(page, path, "#src", "A, -0.1, 0.01, rct\nSmith, 2010, -0.3, 0.02, rct\nC, -0.2, 0.02, obs");
    await expect(page.locator("#results tbody")).toContainText("Line 2");
    expect(await page.evaluate((f) => window[f](), fn)).toBeNull();
  }
});

test("quantile-ma: extra fields, a bad quantile and junk numbers are refused", async ({ page }) => {
  const row = (n) => Array.from({ length: n }, (_, i) => `S${i}, -1, 0.2, -2, 0.2, -3, 0.2`).join("\n");
  const go = async (q, d) => { await page.goto("/quantile-ma/index.html"); await page.fill("#f-quantiles", q); await page.fill("#f-data", d); await page.click("#btn-run"); };
  await go("0.25, 0.5, 0.75", row(3).replace("S1, -1, 0.2", "S1, -1, 0.2, -1.5, 0.2"));
  await expect(page.locator("#result")).toContainText("Line 2");
  await go("10%, 0.5, 0.75, 0.9", row(3));
  await expect(page.locator("#result")).toContainText("not a quantile");
  await go("0.25, 0.5, 0.75", row(3).replace("S2, -1", "S2, -1x"));
  await expect(page.locator("#result")).toContainText("Line 3");
  await go("0.25, 0.5, 0.75", row(3));
  await expect(page.locator("#result table tr")).toHaveCount(4);
});

test("nmi: a blank effect is refused, not read as 0, and the last network is cleared", async ({ page }) => {
  await page.goto("/nmi/index.html");
  await page.locator("button", { hasText: /run|fit|interpolate/i }).first().click();
  await expect(page.locator("#net tr").first()).toBeVisible();
  await page.locator("#rows tr").first().locator("input").nth(4).fill("");
  await page.locator("button", { hasText: /run|fit|interpolate/i }).first().click();
  await expect(page.locator("#err")).toContainText("Nothing was calculated");
  await expect(page.locator("#net tr")).toHaveCount(0);
});

test("nmi: an SE of 1e309 (Infinity) is refused with the SE message, not used", async ({ page }) => {
  await page.goto("/nmi/index.html");
  await page.locator("button", { hasText: /run|fit|interpolate/i }).first().click();
  await expect(page.locator("#net tr").first()).toBeVisible();
  // a number input keeps "1e309" as typed text where the browser allows it; either way it must not be used.
  await page.locator("#rows tr").first().locator("input").nth(5).evaluate(el => { el.type = "text"; el.value = "1e309"; });
  await page.locator("button", { hasText: /run|fit|interpolate/i }).first().click();
  await expect(page.locator("#err")).toContainText("SEs above 0");
  await expect(page.locator("#err")).toContainText("Nothing was calculated");
  await expect(page.locator("#net tr")).toHaveCount(0);
});

test("multi-outcome NMA: decimal commas, short rows and bad SEs are refused by line", async ({ page }) => {
  const ok = "S1, A, B, -0.3, 0.1, -0.35, 0.12\nS2, A, B, -0.25, 0.11, -0.32, 0.13\n";
  for (const bad of ["S3, A, C, -0,45, 0,12, -0,50, 0,15", "S3, A, C, -0.45, 0.12", "S3, A, C, -0.45, -0.1, -0.5, 0.15", "S3, A, C, -0.45, NA, -0.5, 0.15"]) {
    await set(page, "/multi-outcome-nma/index.html", "#src", ok + bad);
    await expect(page.locator("#meta")).toContainText("Line 3");
    await expect(page.locator("#effects tbody tr")).toHaveCount(0);
  }
});

test("nmi: two subgroups at the same EM level are pooled, not cut to subgroup 1 (R rma FE 1.0645, SE 0.2128)", async ({ page }) => {
  await page.goto("/nmi/index.html");
  await page.locator("#rows tr").nth(1).locator("input").nth(3).fill("1");
  await page.locator("button", { hasText: /run|fit|interpolate/i }).first().click();
  const row = page.locator("#interprows tr").nth(1);
  await expect(row).toContainText("same EM level: both subgroups pooled");
  await expect(row).toContainText("1.065");
  await expect(row).toContainText("0.213");
  // x* = 0.5 is off that study's only level (1): the pool assumes no effect modification there, and the page says so.
  await expect(page.locator("#nmi-warn")).toContainText(/TRIAL-2: .*outside the only effect-modifier level observed/);
  // At its level (x* = 1) the same pool, and no warning.
  await page.locator("#xstar").fill("1");
  await page.locator("button", { hasText: /run|fit|interpolate/i }).first().click();
  await expect(page.locator("#interprows tr").nth(1)).toContainText("1.065");
  await expect(page.locator("#nmi-warn")).not.toContainText("TRIAL-2");
});

test("multi-outcome NMA: a multi-arm study whose rows share no arm or list every pair is refused, naming it", async ({ page }) => {
  const base = "S1, A, B, -0.30, 0.10\nS2, A, C, -0.45, 0.12\nS3, B, C, -0.15, 0.11\nS4, A, D, -0.1, 0.2\n";
  for (const [m, why] of [["M, A, B, -0.2, 0.12\nM, B, C, -0.3, 0.13\nM, C, D, 0.1, 0.13", "do not share one arm"],
    ["M, A, B, -0.2, 0.12\nM, A, C, -0.5, 0.13\nM, B, C, -0.3, 0.13", "3 rows for 3 arms"]]) {
    await set(page, "/multi-outcome-nma/index.html", "#src", base + m);
    await expect(page.locator("#meta")).toContainText(/[Ss]tudy M\b/);
    await expect(page.locator("#meta")).toContainText(why);
    await expect(page.locator("#effects tbody tr")).toHaveCount(0);
  }
});

test("global inconsistency: bus names with a comma keep their identity (a tree stays a tree)", async ({ page }) => {
  await page.goto("/nma-global-inconsistency/index.html");
  await page.waitForFunction(() => window.MaComparisons && document.getElementById("btn-bus-load"));
  const arm = (treatment, mean) => ({ treatment, mean, sd: 1, n: 200 });
  await page.evaluate((env) => window.MaComparisons.write(env), { _schema: "ma-comparisons-v1", effectMeasure: "MD", studies: [
    { id: "S1", arms: [arm("Placebo", 0.1), arm("Drug, low", 0)] }, { id: "S2", arms: [arm("Drug low", 0.1), arm("C", 0)] },
    { id: "S3", arms: [arm("Placebo", 1), arm("C", 0)] }] });
  await page.locator("#btn-bus-load").click();
  await expect(page.locator("#src")).toHaveValue(/"Drug, low"/);
  const r = await page.evaluate(() => window._almLastNgi());
  expect(r.trts.length).toBe(4); expect(r.dDf).toBe(0);
  await expect(page.locator("#lr-result")).toContainText("not testable");
});

test("network pages: a first line of words that does not name the columns is skipped with a visible warning; 1e309 is refused", async ({ page }) => {
  await set(page, "/nma-global-inconsistency/index.html", "#src", "A, B, unavailable, unavailable\nA, B, 0.1, 0.1\nA, C, 0.8, 0.1\nB, C, 0.45, 0.1");
  await expect(page.locator("#lr-result")).toContainText("Line 1 was read as a column header and skipped");
  await expect(page.locator("#lr-result")).toContainText("A, B, unavailable, unavailable");
  expect((await page.evaluate(() => window._almLastNgi())).dDf).toBe(1);
  await set(page, "/cross-network/index.html", "#src", "<img src=x onerror=window.__xss=1>, -0.55, 0.014, obs\n<img src=x onerror=window.__xss=1>, -0.50, 0.012, obs");
  await expect(page.locator("#results tbody")).toContainText("<img src=x");
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  await page.goto("/quantile-ma/index.html");
  await page.fill("#f-quantiles", "0.25, 0.75");
  await page.fill("#f-data", "S1, -1, 0.2, -2, 0.2\nS2, 1e309, 0.2, -3, 0.2\nS3, -2, 0.2, -4, 0.2");
  await page.click("#btn-run");
  await expect(page.locator("#result")).toContainText("Line 2");
});

test("nmi: study and treatment names with markup are shown as text, never run", async ({ page }) => {
  await page.goto("/nmi/index.html");
  const run = () => page.locator("button", { hasText: /run|fit|interpolate/i }).first().click();
  await run();
  await expect(page.locator("#net tr").first()).toBeVisible();
  const N = "<img src=x onerror=window.__xss=1>", T = "<img src=y onerror=window.__xss=2>";
  await page.locator("#rows tr").nth(0).locator("input").nth(0).fill(N);
  for (const i of [0, 1]) await page.locator("#rows tr").nth(i).locator("input").nth(2).fill(T);
  await run();
  await expect(page.locator("#interprows")).toContainText(N);
  await expect(page.locator("#net")).toContainText(T);
  await page.locator("#rows tr").nth(0).locator("input").nth(0).fill('Smith "2001"');   // a quote must not end the value attribute
  await run();
  await page.locator("#add").click();   // re-renders the rows from their values
  await expect(page.locator("#rows tr").nth(0).locator("input").nth(0)).toHaveValue('Smith "2001"');
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
});

test("multi-outcome NMA: rows that share their second arm fit like the same rows turned round", async ({ page }) => {
  const base = "S1, A, B, -0.30, 0.10\nS2, A, C, -0.45, 0.12\nS3, B, C, -0.15, 0.11\n";
  const fit = async (m) => { await set(page, "/multi-outcome-nma/index.html", "#src", base + m); return page.locator("#effects tbody").innerText(); };
  const a = await fit("M, B, A, 0.2, 0.12\nM, C, A, 0.5, 0.13"), b = await fit("M, A, B, -0.2, 0.12\nM, A, C, -0.5, 0.13");
  expect(a).not.toBe(""); expect(a).toBe(b);
});
