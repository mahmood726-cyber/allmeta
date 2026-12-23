// exact-rare-events: shared/gmeta-exact.js against R gmeta 2.3-1 (method "exact1", Liu et al. 2014 JASA).
// Reference: exact-rare-events/validate/gmeta-reference.json, written by gmeta-reference.R in the same folder: the real
// R code of gmeta (gmeta.exact.indiv, gmeta.exact.combine, .Estimates), with BiasedUrn's two compiled functions replaced
// by exact enumeration of Fisher's noncentral hypergeometric distribution (BiasedUrn is not available in webR).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../../..");
const G = require(path.join(root, "shared/gmeta-exact.js"));
const ref = JSON.parse(readFileSync(path.join(root, "exact-rare-events/validate/gmeta-reference.json"), "utf8"));
// The unadjusted interval does not depend on the Nelder-Mead fit (weights equal 1/se-type quantities only through it, but
// the effect is below 1e-7). The weights, the odds-ratio estimate and the adjusted interval do: on the two sets with a flat
// likelihood ("zeros", "small4") R's optim stops at a point that differs by up to 4.3e-5 from the page's after
// 1e-16 differences in dbinom/dbeta/lgamma; elsewhere agreement is 1e-13.
let TOL = 1e-6;
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));
function same(got, want, what) {
  if (want === "Inf" || want === "-Inf") { assert.equal(got, want === "Inf" ? Infinity : -Infinity, `${what}: R ${want}, page ${got}`); return; }
  if (want === null) { assert.ok(got == null || Number.isNaN(got), `${what}: R has no value, page ${got}`); return; }
  assert.ok(typeof got === "number" && Number.isFinite(got), `${what}: page has ${got}, R ${want}`);
  assert.ok(rel(got, want) <= TOL, `${what}: page ${got}, R ${want}, scaled difference ${rel(got, want)}`);
}

test("exact1 equals R gmeta on 6 data sets x 2 levels (weights, odds ratio, CD median, interval, p-value, adjusted versions)", () => {
  assert.equal(ref.length, 12);
  for (const s of ref) {
    const g = G.exact1(s.x, s.n, s.y, s.m, { level: s.level }), tag = `${s.id}@${s.level}`;
    TOL = 1e-4;
    s.weight.forEach((w, i) => same(g.weight[i], w, `${tag} weight ${i}`));
    s.pt_hat.forEach((w, i) => same(g.ptHat[i], w, `${tag} pt ${i}`));
    s.pc_hat.forEach((w, i) => same(g.pcHat[i], w, `${tag} pc ${i}`));
    same(g.orHat, s.or_hat, `${tag} or.hat`);
    same(g.orHat, s.or_hat, `${tag} or.hat`);
    TOL = 1e-6;
    same(g.mean, s.mean, `${tag} median`);
    same(g.ci[0], s.ci[0], `${tag} lower`); same(g.ci[1], s.ci[1], `${tag} upper`);
    same(g.pvalue, s.pvalue, `${tag} p`);
    TOL = 1e-4;
    same(g.meanAdj, s.mean_adj, `${tag} median adj`);
    same(g.ciAdj[0], s.ci_adj[0], `${tag} lower adj`); same(g.ciAdj[1], s.ci_adj[1], `${tag} upper adj`);
    same(g.pvalueAdj, s.pvalue_adj, `${tag} p adj`);
    TOL = 1e-6;
    s.indiv_med.forEach((w, i) => same(g.indiv[i].median, w, `${tag} study ${i} median`));
    s.indiv_ci.forEach((w, i) => { same(g.indiv[i].ci[0], w[0], `${tag} study ${i} lower`); same(g.indiv[i].ci[1], w[1], `${tag} study ${i} upper`); });
  }
});
