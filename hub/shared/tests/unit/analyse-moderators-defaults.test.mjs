// Moe M1: moderators were suggested by column order (the first extra column was analysed at once) and could be effect sizes, SEs or derived columns.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
const require = createRequire(import.meta.url), M = require("../../../../shared/analyse-moderators.js");
const ROOT = resolve(fileURLToPath(new URL("../../../../", import.meta.url)));
test("effect sizes, SEs, variances, intervals, weights and derived columns are circular; study characteristics are not", () => {
  for (const n of ["Hedges g", "Std err", "SE", "sei", "vi", "Derived effect", "Derived sampling variance", "Weight", "Lower CI", "log OR", "source_3_Std err"]) assert.equal(M.circularName(n), true, n);
  for (const n of ["Year", "Age", "Dose", "Country", "Design", "Season", "Risk of bias", "Duration (weeks)", "Sample size", "Region"]) assert.equal(M.circularName(n), false, n);
});
test("the page chooses no moderator by itself and never lists a circular column", async () => {
  const browser = await chromium.launch();
  try {
    const page = await (await browser.newContext()).newPage();
    await page.route("file:///**", (r) => r.fulfill({ path: fileURLToPath(r.request().url()) }).catch(() => r.abort()));   // fileURLToPath is right on Windows and Linux; stripping the leading slash of the pathname is only right on Windows
    await page.goto(pathToFileURL(resolve(ROOT, "analyse-my-data/index.html")).href);
    await page.fill("#data", "Study\tEffect\tSE\tWeight\tYear\tSetting\na\t-0.5\t0.2\t10\t2001\tclinic\nb\t-0.4\t0.15\t12\t2003\tcommunity\nc\t-0.7\t0.25\t8\t2005\tclinic\nd\t-0.2\t0.1\t20\t2007\tcommunity\ne\t-0.6\t0.3\t6\t2009\tclinic\nf\t-0.45\t0.2\t11\t2011\tcommunity");
    await page.click("#go"); await page.waitForTimeout(1500);
    const s = await page.evaluate(() => { const m = document.querySelector("#mod-col"); return m ? { value: m.value, options: [...m.options].map((o) => o.textContent), out: document.querySelector("#mod-out").innerText } : null; });
    assert.ok(s, "moderator panel present");
    assert.equal(s.value, ""); assert.match(s.out, /Nothing is chosen for you/);
    assert.ok(s.options.some((o) => /^Year/.test(o)) && s.options.some((o) => /^Setting/.test(o)));
    assert.ok(!s.options.some((o) => /Weight/.test(o)), s.options.join("|"));
  } finally { await browser.close(); }
});
