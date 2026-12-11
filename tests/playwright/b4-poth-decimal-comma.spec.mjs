// [B4] KNOWN_BUGS B14: poth/ must refuse a labelled decimal-comma list by line and show no POTH,
// and an ordinary decimal-point list must still give the base-R value (3 decimals as displayed).
// Run: cd tests/playwright && npx playwright test -c b4.config.mjs b4-poth
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REF = JSON.parse(fs.readFileSync(path.join(HERE, "..", "fixtures", "b4-poth-reference.json"), "utf8"));
const three = REF.cases.find((c) => c.id === "three");
const list = (fmt) => three.sucra.map((v, i) => fmt(v) + "\t" + three.labels[i]).join("\n");

test.beforeEach(async ({ page }) => {
  await page.goto("/poth/index.html");
  await expect(page.locator("#out .big")).toBeVisible();   // the example has rendered
});

test("B14: pasted labelled decimal-comma list is refused naming the lines; no POTH shown", async ({ page }) => {
  await page.fill("#data", list((v) => String(v).replace(".", ",")));
  const out = page.locator("#out");
  await expect(out).toContainText("Not computed");
  await expect(out).toContainText("line 1, line 2, line 3");
  await expect(out).toContainText(/decimal comma/i);
  await expect(page.locator("#out .big")).toHaveCount(0);
  await expect(page.locator("#export-json")).toBeDisabled();
});

test("B14 control: the same list with decimal points shows the base-R POTH", async ({ page }) => {
  await page.fill("#data", list(String));
  await expect(page.locator("#out .big")).toHaveText(three.display);
  await expect(page.locator("#out")).toContainText("n = " + three.n + " treatments");
  await expect(page.locator("#out")).not.toContainText("Not computed");
});
