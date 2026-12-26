// rob-traffic-light: the exported SVG/PNG must not lose text. With the official RoB 2 domain
// names and a realistic study label, rotated domain headers ran above y=0 and study / bar
// labels started at negative x. Every <text> must lie inside the viewBox.
import { test, expect } from "@playwright/test";

const DOMS = "D1: Bias arising from the randomization process, D2: Bias due to deviations from intended interventions, D3: Bias due to missing outcome data, D4: Bias in measurement of the outcome, D5: Bias in selection of the reported result, Overall";
const RAT = ["low", "some", "high", "low", "some", "unclear", "na"];
const NAMES = ["Hamilton-Smith et al. 2019 (ABC trial extension)", "Lee 2020", "Okafor, 2021", "Garcia-Lopez 2018", "Nguyen 2022"];
const DATA = NAMES.map((n, i) => n + ", " + Array.from({ length: 6 }, (_, j) => RAT[(i * 3 + j) % RAT.length]).join(", ")).join("\n");

const clipped = (page) => page.evaluate(() => {
  const svg = document.querySelector("#svg-host svg");
  const vb = svg.viewBox.baseVal, sb = svg.getBoundingClientRect(), sc = sb.width / vb.width;
  const out = [];
  svg.querySelectorAll("text").forEach((t) => {
    const b = t.getBoundingClientRect();
    const x0 = (b.left - sb.left) / sc, x1 = (b.right - sb.left) / sc, y0 = (b.top - sb.top) / sc, y1 = (b.bottom - sb.top) / sc;
    if (x0 < -0.5 || y0 < -0.5 || x1 > vb.width + 0.5 || y1 > vb.height + 0.5) out.push([t.textContent.slice(0, 40), Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1)]);
  });
  return { vb: [vb.width, vb.height], clipped: out, nText: svg.querySelectorAll("text").length };
});

async function setInputs(page, doms, data, title = "") {
  await page.evaluate(([d, t, ti]) => {
    for (const [id, v] of [["f-domains", d], ["f-data", t], ["f-title", ti]]) {
      const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }, [doms, data, title]);
}

test("official RoB 2 domain names + long study label: no <text> outside the viewBox", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.goto("/rob-traffic-light/index.html");
  await setInputs(page, DOMS, DATA);
  const r = await clipped(page);
  expect(r.nText).toBeGreaterThan(20);
  expect(r.clipped).toEqual([]);
});

test("a long plot title is not clipped either", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.goto("/rob-traffic-light/index.html");
  await setInputs(page, DOMS, DATA, "Risk of bias in the included randomised trials of the intervention versus usual care on all-cause mortality at 12 months");
  expect((await clipped(page)).clipped).toEqual([]);
});

test("the built-in example is unclipped and its geometry is unchanged (700 x 722)", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.goto("/rob-traffic-light/index.html");
  const r = await clipped(page);
  expect(r.clipped).toEqual([]);
  expect(r.vb).toEqual([700, 722]);
});

test("labels wider than the average character (capitals, Chinese) are not clipped either", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.goto("/rob-traffic-light/index.html");
  await setInputs(page, "D1: RANDOMISATION PROCESS AND ALLOCATION, D2: DEVIATIONS FROM INTENDED INTERVENTION, Overall",
    "WOMEN WITH MWM HAMMOND-WILLIAMSON COMMUNITY 2019, low, some, high\nLee, low, low, low");
  expect((await clipped(page)).clipped).toEqual([]);
  await setInputs(page, "D1: 随机化过程中产生的偏倚风险评估结果说明, Overall",
    "中国临床试验协作组多中心随机对照研究第三期结果二零一九年报告, low, high",
    "关于干预措施与常规护理比较的随机试验中偏倚风险的总体评估图表说明文字以及补充材料内容与各研究中心结果的完整汇总报告");
  expect((await clipped(page)).clipped).toEqual([]);
});
