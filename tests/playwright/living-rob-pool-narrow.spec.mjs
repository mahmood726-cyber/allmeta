// living-rob-pool at a 390px-wide phone: the document must not be wider than the viewport
// (a wide table / grid track used to push the whole page sideways).
import { test, expect } from "@playwright/test";

test("living-rob-pool: no horizontal page scroll at 390x844", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/living-rob-pool/index.html");
  await page.waitForTimeout(500);
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  expect(m.sw).toBeLessThanOrEqual(m.iw);
});

test("living-rob-pool: the wide table stays reachable by scrolling inside its own container", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/living-rob-pool/index.html");
  await page.waitForTimeout(500);
  const r = await page.evaluate(([sc, tb]) => {
    const box = document.querySelector(sc), t = document.querySelector(tb);
    const cs = getComputedStyle(box);
    const wide = box.scrollWidth > box.clientWidth;
    box.scrollLeft = box.scrollWidth;                       // scroll to the far end
    const last = t.querySelector("tr").lastElementChild.getBoundingClientRect();
    const br = box.getBoundingClientRect();
    return { ox: cs.overflowX, wide, lastRight: last.right, boxRight: br.right, tableW: t.getBoundingClientRect().width, boxW: br.width };
  }, [".tbl-scroll", "#series"]);
  expect(["auto", "scroll"]).toContain(r.ox);
  expect(r.wide).toBe(true);                                // table is wider than the container (it scrolls, not squashed)
  expect(r.lastRight).toBeLessThanOrEqual(r.boxRight + 1);  // last column reachable
});
