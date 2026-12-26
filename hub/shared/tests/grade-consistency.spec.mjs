import { test, expect } from "@playwright/test";
const URL = "/grade-sof/index.html";

test("consistency panel: suggestions with numbers, prompt not override, persistence, arithmetic parity", async ({ page }) => {
  const errs = [];
  page.on("pageerror", (e) => errs.push(String(e)));
  await page.goto(URL);
  await page.evaluate(() => localStorage.clear());
  await page.goto(URL);
  await page.locator("[data-action='wizard-toggle']").first().click();
  const panel = page.locator("#wizard-0");
  await expect(panel.locator(".aux-inputs")).toBeVisible();
  await panel.locator("[data-aux='i2']").fill("82");
  const check = page.locator("#wizard-check-0");
  await expect(check.locator("li[data-domain='inc']").first()).toContainText("82");
  // user judgement left at "not serious" -> prompt, grade untouched
  await expect(check.locator("li.prompt[data-domain='inc']")).toHaveCount(1);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("grade-sof-v1")).outcomes[0].grade.inc)).toBe(0);
  // choose -1: prompt disappears
  await panel.locator("input[data-grade='inc'][value='1']").check();
  await expect(check.locator("li.prompt[data-domain='inc']")).toHaveCount(0);
  // aux persisted and survives reload
  await page.reload();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("grade-sof-v1")).outcomes[0].grade.aux.i2)).toBe("82");
  // arithmetic parity over every state
  const bad = await page.evaluate(() => {
    let n = 0, mism = 0;
    for (const design of ["rct","obs"]) for (let rob=0;rob<3;rob++) for (let inc=0;inc<3;inc++) for (let ind=0;ind<3;ind++) for (let imp=0;imp<3;imp++) for (let pub=0;pub<3;pub++) for (let large=0;large<3;large++) for (const dose of [false,true]) for (const conf of [false,true]) {
      const g = {design,rob,inc,ind,imp,pub,large,dose,conf};
      n++; if (window.__almGrade(g).level !== AlmGradeRules.compute(g).level) mism++;
    }
    return { n, mism };
  });
  expect(bad.n).toBe(5832);
  expect(bad.mism).toBe(0);
  expect(errs).toEqual([]);
});
