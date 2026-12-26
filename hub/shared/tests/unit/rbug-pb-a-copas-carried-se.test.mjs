/**
 * rbug-pb-a-copas-carried-se.test.mjs -- the Copas page must say when a standard error it shows was not
 * computed at that point of the orthogonal line.
 *
 *   node --test hub/shared/tests/unit/rbug-pb-a-copas-carried-se.test.mjs   (from the repo root)
 *
 * Fault class: silent optimiser fallback (found while checking the page against fault classes seen in
 * publication-bias R packages). metasens::copas() takes the standard error of each point of the
 * orthogonal line from the inverse of a finite-difference Hessian. Where that Hessian is not positive
 * definite the square root is NaN, and metasens silently takes the standard error of the PREVIOUS
 * point of the line instead (its only trace is R's "NaNs produced" warning). shared/copas-core.js
 * reproduces this exactly, and the page showed the carried value, its CI and its p-value with nothing
 * beside them. The same holds for the optimiser's own convergence code at each point.
 *
 * Data: 8 simulated studies (seed 21 of the audit's generator; the values are below). metasens 1.5-3
 * on meta 8.3-0 (R 4.5.1, webR) gives TE.adjust 0.240544151479051, seTE.adjust 0.039122341216107373
 * and 12 "NaNs produced" warnings; the page gives the same numbers. The adjusted estimate is point 3
 * of the line; its Hessian is not positive definite, so its SE is point 1's (the no-selection point).
 *
 * The fix changes no number: it adds what each SE is to the fit object and a visible note.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const CC = require(path.join(here, "../../../../shared/copas-core.js"));

const TE = [0.442, 0.201, 0.719, 0.957, 0.563, 0.071, 0.188, 0.253];
const SE = [0.17, 0.082, 0.266, 0.451, 0.18, 0.144, 0.086, 0.065];
function pageFit(te, se) {
  const r = CC.metaforREML(te, se);
  return CC.copas({ TE: te, seTE: se, TE_random: r.TE_random, seTE_random: r.seTE_random, tau: r.tau, ngrid: 20 });
}
const fit = pageFit(TE, SE);

test("the numbers are metasens's (unchanged by the note)", () => {
  assert.equal(fit.refused, null);
  assert.equal(fit.sel_adj, 3);
  assert.ok(Math.abs(fit.TE_adjust - 0.240544151479051) < 1e-9, String(fit.TE_adjust));
  assert.ok(Math.abs(fit.seTE_adjust - 0.039122341216107373) < 1e-12, String(fit.seTE_adjust));
  // the SE shown for the adjusted estimate IS the SE of the first point of the line
  assert.equal(fit.seTE_adjust, fit.seTE_slope[0]);
});

test("the fit says where each standard error comes from", () => {
  assert.ok(Array.isArray(fit.seTE_source), "fit.seTE_source is missing");
  assert.equal(fit.seTE_source.length, fit.TE_slope.length);
  assert.equal(fit.seTE_source[0].kind, "hessian");
  assert.equal(fit.seTE_source[2].kind, "carried");
  assert.equal(fit.seTE_source[2].from, 1, "carried from point 1 of the ordered line");
  assert.equal(fit.adjust_se_carried_from, 1);
  // every 'hessian' point has a usable Hessian SE, every other one has not
  const ord = CC.revOrder(fit.publprob_unord);
  fit.seTE_source.forEach((s, i) => {
    const h = fit.seTE_hessian[ord[i]];
    assert.equal(s.kind === "hessian", h > 0, "point " + (i + 1));
  });
});

test("a fit with every Hessian usable reports no carried SE", () => {
  // 25 simulated studies (seed 24): no NaN in R, none here
  const te = [0.202, 0.294, 0.548, -0.257, 0.155, -0.48, -0.059, 0.207, -0.021, -0.299, -0.628, 0.275, 0.16, 0.233, 0.729, 0.47, -0.1, 0.094, 0.004, 0.345, 0.219, -0.552, 0.327, -0.024, 0.058];
  const se = [0.199, 0.135, 0.216, 0.315, 0.067, 0.205, 0.091, 0.189, 0.306, 0.311, 0.39, 0.085, 0.058, 0.08, 0.408, 0.418, 0.271, 0.166, 0.143, 0.205, 0.309, 0.177, 0.157, 0.449, 0.088];
  const f = pageFit(te, se);
  assert.equal(f.refused, null);
  assert.ok(Math.abs(f.TE_adjust - 0.098135199092181644) < 1e-9);       // metasens 1.5-3, as above
  assert.ok(Array.isArray(f.seTE_source), "fit.seTE_source is missing");
  assert.ok(f.seTE_source.every(s => s.kind === "hessian"));
  assert.equal(f.adjust_se_carried_from, null);
});

test("the note text names the point the SE was taken from, and the convergence codes", () => {
  const N = require(path.join(here, "../../../../copas/copas-fit-notes.js"));
  const n = N.notes(fit);
  assert.match(n.adjust, /standard error/i);
  assert.match(n.adjust, /not (computed|computable) at/i);
  assert.match(n.adjust, /1\.000/, "names the publication probability of the source point");
  assert.equal(n.marks[2], true);
  assert.equal(n.marks[0], false);
  assert.match(n.table, /4 of the 10 points/);
  // a clean fit gives no note at all
  const clean = N.notes({ refused: null, sel_adj: 1, publprob: [1, 0.8], seTE_source: [{ kind: "hessian" }, { kind: "hessian" }],
                          adjust_se_carried_from: null, convergence_slope: [0, 0], convergence_rsb: [0, 0],
                          optim_try_failures: { contour: 0, slope: 0, rsb: 0 } });
  assert.equal(clean.adjust, null); assert.equal(clean.table, null);
  // a non-zero optimiser code is reported
  const bad = N.notes({ refused: null, sel_adj: 1, publprob: [1, 0.8], seTE_source: [{ kind: "hessian" }, { kind: "hessian" }],
                        adjust_se_carried_from: null, convergence_slope: [0, 0], convergence_rsb: [0, 52],
                        optim_try_failures: { contour: 0, slope: 0, rsb: 0 } });
  assert.match(bad.table, /did not report convergence/);
});

test("the page loads the notes and shows them", () => {
  const html = readFileSync(path.join(here, "../../../../copas/index.html"), "utf8");
  assert.ok(html.indexOf('src="copas-fit-notes.js"') > html.indexOf('src="../shared/copas-core.js"'));
  assert.match(html, /AlmCopasFitNotes/);
  assert.match(html, /id="fit-notes"/);
});

test("the HTA publication-bias panel carries the same information", () => {
  const F = require(path.join(here, "../../../../HTA/src/engine/frontierMeta.js"));
  const r = new F.AdvancedPublicationBias().copasModel(TE.map((y, i) => ({ effect: y, se: SE[i] })));
  assert.equal(r.adjustedSECarriedFrom, 1, "publication probability of the point the SE was computed at");
  assert.equal(r.seCarried, 4);
  const ui = readFileSync(path.join(here, "../../../../HTA/src/ui/advancedUI.js"), "utf8");
  assert.match(ui, /adjustedSECarriedFrom != null/);
});

test('a diagonal approximation is not described as the previous point\'s standard error', () => {
  const N = createRequire(import.meta.url)('../../../../copas/copas-fit-notes.js');
  const t = N.notes({ seTE_source: [{ kind: 'diagonal' }, { kind: 'hessian' }], publprob: [0.9, 0.8], sel_adj: 1 }).table;
  assert.match(t, /At 1 of the 2 points .* approximation/); assert.doesNotMatch(t, /previous point/);
});
