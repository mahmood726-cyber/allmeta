// Citation Chaser must not report reach as coverage: dropped seed lines, failed
// reference batches and truncated cited-by lists have to show up in the final
// status line. OpenAlex is mocked with page.route (no network).
import { test, expect } from "@playwright/test";

const work = (i, refs = []) => ({
  id: `https://openalex.org/W${i}`, title: `T${i}`, publication_year: 2000 + (i % 20),
  doi: `https://doi.org/10.1/x${i}`, cited_by_count: i, authorships: [], referenced_works: refs,
});

async function mockOpenAlex(page, { nRefs = 100, failBatchContaining = "W1040", citeCount = 3000, citeMeta = true } = {}) {
  const calls = [];
  await page.route("https://api.openalex.org/**", (route) => {
    const u = route.request().url();
    calls.push(u);
    if (/\/works\/W1(\?|$)/.test(u) && !u.includes("filter")) {
      return route.fulfill({ json: work(1, Array.from({ length: nRefs }, (_, k) => `https://openalex.org/W${1000 + k}`)) });
    }
    if (u.includes("filter=openalex_id:")) {
      const ids = decodeURIComponent(u).match(/openalex_id:([^&]*)/)[1].split("|");
      if (failBatchContaining && ids.includes(failBatchContaining)) return route.fulfill({ status: 500, body: "boom" });
      return route.fulfill({ json: { results: ids.map((i) => work(Number(i.slice(1)))) } });
    }
    if (u.includes("filter=cites:")) {
      const n = Number(u.match(/per-page=(\d+)/)[1]);
      const body = { results: Array.from({ length: Math.min(n, citeCount) }, (_, k) => work(5000 + k)) };
      if (citeMeta) body.meta = { count: citeCount };
      return route.fulfill({ json: body });
    }
    return route.fulfill({ status: 404, body: "{}" });
  });
  return calls;
}

async function runChase(page, { seeds = "W1", direction = "both", max = "500" } = {}) {
  await page.goto("/citation-chaser/index.html");
  await page.fill("#seeds", seeds);
  await page.selectOption("#direction", direction);
  await page.fill("#max-cites", max);
  await page.click("#btn-run");
  await expect(page.locator("#status")).toContainText(/^(Done|Cancelled|Unexpected|No valid)/, { timeout: 20_000 });
  return (await page.locator("#status").innerText()).replace(/\s+/g, " ");
}

test("a failed reference batch is reported with the references it covered", async ({ page }) => {
  await mockOpenAlex(page, { citeCount: 0 });
  const s = await runChase(page, { direction: "refs" });
  expect(s).toMatch(/^Done\./);
  expect(s).toContain("Not collected");
  expect(s).toMatch(/40 of 100 references/);
  expect(s).toMatch(/1 (reference )?request failed/);
  await expect(page.locator("#status")).toHaveClass(/warning/);
});

test("cited-by truncation shows returned vs total (meta.count)", async ({ page }) => {
  const calls = await mockOpenAlex(page, { failBatchContaining: null });
  const s = await runChase(page, { direction: "cites", max: "500" });
  expect(s).toMatch(/cited-by 200 of 3,?000/);
  await expect(page.locator("#status")).toHaveClass(/warning/);
  // fetch URL must be unchanged (one page of min(200,max))
  expect(calls.filter((c) => c.includes("cites")).length).toBe(1);
  expect(calls.find((c) => c.includes("cites"))).toContain("per-page=200");
});

test("unrecognised seed lines are counted and listed, valid ones still run", async ({ page }) => {
  await mockOpenAlex(page, { failBatchContaining: null, citeCount: 0 });
  const s = await runChase(page, { seeds: "W1\nnot a citation\nPMID 12345\nhttp://example.org/x", direction: "refs" });
  expect(s).toMatch(/3 seed lines not recognised/);
  expect(s).toContain("PMID 12345");
  await expect(page.locator("#status")).toHaveClass(/warning/);
});

test("doi: and http(s)://(dx.)doi.org/ spellings are accepted as seeds, case-insensitively", async ({ page }) => {
  await page.goto("/citation-chaser/index.html");
  const parsed = await page.evaluate(() => window.__almChase.parseSeedInput([
    "doi:10.1/abc", "DOI: 10.2/Def", "http://doi.org/10.1/z", "HTTPS://DX.DOI.ORG/10.3/Q", "https://doi.org/10.4/ok", "10.5/bare", "PMID 12345",
  ].join("\n")));
  expect(parsed).toEqual([
    { type: "doi", id: "10.1/abc" }, { type: "doi", id: "10.2/Def" }, { type: "doi", id: "10.1/z" },
    { type: "doi", id: "10.3/Q" }, { type: "doi", id: "10.4/ok" }, { type: "doi", id: "10.5/bare" },
  ]);
});

test("a clean run says nothing is missing and keeps the plain Done line", async ({ page }) => {
  await mockOpenAlex(page, { failBatchContaining: null, citeCount: 30 });
  const s = await runChase(page, { direction: "both", max: "50" });
  expect(s).toMatch(/^Done\. 131 unique works, 100 refs, 30 cited-by\.?$/);
  expect(s).not.toContain("Not collected");
  await expect(page.locator("#status")).not.toHaveClass(/warning/);
});
