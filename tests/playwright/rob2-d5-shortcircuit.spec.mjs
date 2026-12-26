// RoB 2 domain 5 (Higgins/Sterne 2019 guidance, Table 14): "Any answer / Either 5.2 or 5.3 Y/PY -> High"
// regardless of 5.1 and of the other question. The page's D5 judge read both 5.2 and 5.3 eagerly, so
// {5.2: 'Y'} alone returned "ni" ("no information") instead of "high" - unlike D1 (1.2 = N), D2 and D4,
// which already short-circuit. Every other combination must stay exactly as it was.
import { test, expect } from "@playwright/test";

const D5 = (page, a) => page.evaluate((x) => window.__almRoB2({ D5: x }).D5, a);

test.describe("rob2 D5 short-circuit", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/rob2/index.html");
    await page.waitForFunction(() => typeof window.__almRoB2 === "function");
  });

  for (const v of ["Y", "PY"]) {
    test(`5.2 = ${v} alone is High`, async ({ page }) => {
      expect(await D5(page, { "5.2": v })).toBe("high");
    });
    test(`5.3 = ${v} alone is High`, async ({ page }) => {
      expect(await D5(page, { "5.3": v })).toBe("high");
    });
  }

  test("a Y on one of 5.2 / 5.3 is High whatever 5.1 and the other question say", async ({ page }) => {
    for (const other of ["Y", "PY", "PN", "N", "NI", undefined]) {
      for (const first of ["Y", "PY", "PN", "N", "NI", undefined]) {
        const a52 = { "5.2": "Y" }, a53 = { "5.3": "Y" };
        if (other !== undefined) { a52["5.3"] = other; a53["5.2"] = other; }
        if (first !== undefined) { a52["5.1"] = first; a53["5.1"] = first; }
        expect(await D5(page, a52), JSON.stringify(a52)).toBe("high");
        expect(await D5(page, a53), JSON.stringify(a53)).toBe("high");
      }
    }
  });

  test("unchanged: missing answers without a Y/PY on 5.2 / 5.3 are still 'ni'", async ({ page }) => {
    expect(await D5(page, {})).toBe("ni");
    expect(await D5(page, { "5.2": "N" })).toBe("ni");
    expect(await D5(page, { "5.3": "N" })).toBe("ni");
    expect(await D5(page, { "5.2": "NI" })).toBe("ni");
    expect(await D5(page, { "5.2": "N", "5.3": "N" })).toBe("ni"); // needs 5.1
  });

  test("unchanged: all 216 combinations of 5.1/5.2/5.3 (each Y, PY, PN, N, NI or unanswered) match Table 14", async ({ page }) => {
    const bad = await page.evaluate(() => {
      const ans = ["Y", "PY", "PN", "N", "NI", null];
      const yy = (v) => v === "Y" || v === "PY", nn = (v) => v === "N" || v === "PN";
      // Table 14, with 'ni' when a question that decides the verdict is unanswered.
      const oracle = (a) => {
        if (yy(a["5.2"]) || yy(a["5.3"])) return "high";
        if (a["5.2"] == null || a["5.3"] == null) return "ni";
        if (nn(a["5.2"]) && nn(a["5.3"])) return a["5.1"] == null ? "ni" : (yy(a["5.1"]) ? "low" : "some");
        return "some";
      };
      const out = [];
      for (const q1 of ans) for (const q2 of ans) for (const q3 of ans) {
        const a = {};
        if (q1) a["5.1"] = q1; if (q2) a["5.2"] = q2; if (q3) a["5.3"] = q3;
        const got = window.__almRoB2({ D5: a }).D5, want = oracle(a);
        if (got !== want) out.push(JSON.stringify(a) + " got " + got + " want " + want);
      }
      return out;
    });
    expect(bad).toEqual([]);
  });

  test("D5 high feeds the overall judgement once the other domains are answered", async ({ page }) => {
    const r = await page.evaluate(() => window.__almRoB2({
      D1: { "1.1": "Y", "1.2": "Y", "1.3": "N" }, D5: { "5.2": "Y" },
    }));
    expect(r.D5).toBe("high");
    expect(r.D1).toBe("low");
  });
});
