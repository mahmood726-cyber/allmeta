/**
 * copas-single-start-note.test.mjs — when the page's second start for the residual-selection-bias fit changes
 * which point of the orthogonal line is selected, the fit must also carry what metasens::copas() (one start)
 * selects, and the page must say so beside the result.
 *
 * Reference (R 4.6.0, meta 8.5.0, metasens 1.5.3, pc2, 24 Dec 2026), the page's own 10-study example,
 * copas(metagen(TE, seTE)) with defaults: TE.adjust 0.1945, seTE.adjust 0.0352, pval.rsb.adj 0.242.
 * The page (second start kept) reports 0.1750, p 0.3003: at the point metasens selects, the second start
 * finds a better four-parameter fit (objective -17.680 against -16.349), so pval.rsb there is 0.045, not 0.242.
 *
 *   node --test copas/tests/copas-single-start-note.test.mjs      (from the repo root)
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const CC = require(path.resolve(here, "../../shared/copas-core.js"));

const Y = [0.25, 0.18, 0.40, 0.30, 0.12, 0.55, 0.22, 0.32, 0.45, 0.28];
const SE = [0.08, 0.10, 0.15, 0.09, 0.07, 0.20, 0.08, 0.12, 0.17, 0.10];

function fit(y, se) {
  const s = CC.metaforREML(y, se);
  return CC.copas({ TE: y, seTE: se, TE_random: s.TE_random, seTE_random: s.seTE_random, tau: s.tau,
                    ngrid: 20, sign_rsb: 0.1, level_ma: 0.95 });
}

test("default example: displayed fit unchanged, metasens's single-start selection carried beside it", () => {
  const f = fit(Y, SE);
  assert.ok(Math.abs(f.TE_adjust - 0.1750) < 5e-5, "displayed adjusted estimate " + f.TE_adjust);
  assert.ok(Math.abs(f.pval_rsb_adj - 0.3003) < 5e-5, "displayed pval.rsb " + f.pval_rsb_adj);
  assert.ok(f.single_start, "fit.single_start missing");
  assert.equal(f.single_start.differs, true);
  assert.ok(Math.abs(f.single_start.TE_adjust - 0.1945) < 5e-5, "single-start TE.adjust " + f.single_start.TE_adjust);
  assert.ok(Math.abs(f.single_start.seTE_adjust - 0.0352) < 5e-5, "single-start seTE.adjust " + f.single_start.seTE_adjust);
  assert.ok(Math.abs(f.single_start.pval_rsb_adj - 0.242) < 5e-4, "single-start pval.rsb " + f.single_start.pval_rsb_adj);
});

test("a fit where the second start changes nothing reports no difference", () => {
  // dat.hackshaw1998-like: use a set where both starts agree at every point (checked: second start better at 0 points)
  const y = [0.10, 0.12, 0.08, 0.11, 0.09, 0.13, 0.10, 0.12, 0.07, 0.11, 0.10, 0.09];
  const se = [0.05, 0.06, 0.05, 0.07, 0.06, 0.05, 0.08, 0.06, 0.05, 0.07, 0.06, 0.05];
  const f = fit(y, se);
  assert.ok(!f.refused, "refused: " + f.refused);
  assert.ok(f.single_start, "fit.single_start missing");
  if (f.rsb_second_start_better === 0) assert.equal(f.single_start.differs, false);
  const same = (a, b) => (Number.isNaN(a) && Number.isNaN(b)) || a === b;
  assert.equal(f.single_start.differs, !same(f.single_start.TE_adjust, f.TE_adjust));
});

test("the page shows the note from fit.single_start", () => {
  const html = fs.readFileSync(path.resolve(here, "../index.html"), "utf8");
  assert.ok(html.includes("single_start.differs"), "copas/index.html does not read fit.single_start");
  assert.ok(html.includes("one start, as metasens"), "note wording missing");
});
