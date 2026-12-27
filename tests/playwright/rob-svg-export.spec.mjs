import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

// The downloaded traffic-light figure must be well-formed XML whatever the study label holds.
for (const [name, label] of [
  ["non-breaking space", "Smith\u00a02019"],
  ["control character", "Smith\u000b2019"],
  ["markup and quotes", `<img src=x onerror=alert(1)> & "O'Brien"`],
]) {
  test(`SVG download is well-formed XML: ${name}`, async ({ page }) => {
    await page.goto("/rob/index.html");
    await page.evaluate(l => window.__almRob.addStudy(l, "double-blind", "RoB2"), label);
    await page.click("[data-act='confirm-all']");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#btn-export-svg")]);
    const error = await page.evaluate(
      s => new DOMParser().parseFromString(s, "image/svg+xml").querySelector("parsererror")?.textContent || "",
      readFileSync(await dl.path(), "utf8"));
    expect(error).toBe("");
  });
}
