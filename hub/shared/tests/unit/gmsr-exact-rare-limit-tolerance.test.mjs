// exact-rare-events: R gmeta 2.3-1 finds every limit with uniroot(tol = 0.001) on the odds-ratio scale
// (.quantileCD, gmeta.r line 785). For very small odds ratios the search stops at the end of its bracket, a power of
// ten, so the reported limit can be several times too small. The page copies R's rule on purpose (parity), so it must
// also give the value of the same confidence distribution solved to full precision, and say so when the two differ.
// Data: the audit's example (register row G4) and a search over random rare-event sets.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const G = require(path.join(root, "shared/gmeta-exact.js"));
const D = require(path.join(root, "shared/rate-glmm.js"))._dist;
const pnorm = (z) => D.pnormUpper(-z);
// the combined confidence distribution, written out independently of the engine's quantile code
function cd(x, n, y, m, w, theta) {
  let z = 0; const sw = Math.sqrt(w.reduce((a, b) => a + b * b, 0));
  for (let i = 0; i < x.length; i++) { let ff = G.midp(x[i], n[i], m[i], x[i] + y[i], theta); ff = ff < 1 - 1e-12 ? ff : 1 - 1e-12; z += w[i] * D.qnorm(ff); }
  return pnorm(z / sw);
}
const audit = { x: [0, 1, 0], n: [2000, 3000, 1500], y: [30, 60, 25], m: [2000, 3000, 1500] };

test("audit example G4: R's rule returns the bracket end 1e-05; the full-precision lower limit is several times larger and has confidence 0.025", () => {
  const g = G.exact1(audit.x, audit.n, audit.y, audit.m, {});
  assert.ok(Math.abs(Math.exp(g.ci[0]) / 1e-5 - 1) < 1e-6, `R-rule lower limit kept for parity: ${Math.exp(g.ci[0])}`);
  assert.ok(g.converged, "converged values are returned");
  const lo = Math.exp(g.converged.ci[0]), hi = Math.exp(g.converged.ci[1]), md = Math.exp(g.converged.mean);
  assert.ok(lo / Math.exp(g.ci[0]) > 3, `full-precision lower limit ${lo} against R rule ${Math.exp(g.ci[0])}`);
  assert.ok(Math.abs(cd(audit.x, audit.n, audit.y, audit.m, g.weight, lo) - 0.025) < 1e-9);
  assert.ok(Math.abs(cd(audit.x, audit.n, audit.y, audit.m, g.weight, hi) - 0.975) < 1e-9);
  assert.ok(Math.abs(cd(audit.x, audit.n, audit.y, audit.m, g.weight, md) - 0.5) < 1e-9);
  // R's own reported lower limit does not have confidence 0.025
  assert.ok(Math.abs(cd(audit.x, audit.n, audit.y, audit.m, g.weight, Math.exp(g.ci[0])) - 0.025) > 0.01);
  assert.ok(G.toleranceGap(g) > 0.5);
});

test("ordinary odds ratios: R's rule and the full-precision values agree within 1%, so no note is due", () => {
  const sets = [
    { x: [12, 20, 15], n: [100, 150, 120], y: [18, 30, 25], m: [100, 150, 120] },
    { x: [3, 5, 2, 6], n: [80, 90, 70, 110], y: [4, 4, 3, 5], m: [80, 90, 70, 110] },
  ];
  for (const s of sets) { const g = G.exact1(s.x, s.n, s.y, s.m, {}); assert.ok(G.toleranceGap(g) < 0.01, `gap ${G.toleranceGap(g)}`); }
});

test("random rare-event sets: full-precision limits always sit on the confidence distribution; R's rule is off by up to a factor of ten", () => {
  let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  let worst = 0, done = 0;
  for (let it = 0; it < 60; it++) {
    const K = 2 + Math.floor(rnd() * 5), x = [], n = [], y = [], m = [];
    for (let i = 0; i < K; i++) { const N = 50 + Math.floor(rnd() * 400); n.push(N); m.push(N); x.push(rnd() < 0.75 ? 0 : 1); y.push(3 + Math.floor(rnd() * 40)); }
    let g; try { g = G.exact1(x, n, y, m, {}); } catch (e) { continue; }
    if (!(g.ci[0] > -Infinity) || !(g.converged.ci[0] > -Infinity)) continue;
    done++;
    assert.ok(Math.abs(cd(x, n, y, m, g.weight, Math.exp(g.converged.ci[0])) - 0.025) < 1e-8);
    assert.ok(Math.abs(cd(x, n, y, m, g.weight, Math.exp(g.converged.ci[1])) - 0.975) < 1e-8);
    worst = Math.max(worst, Math.exp(g.converged.ci[0] - g.ci[0]));
  }
  assert.ok(done >= 20, `${done} sets with a finite lower limit`);
  assert.ok(worst > 4, `largest ratio full-precision / R-rule lower limit: ${worst}`);
});

test("the page shows the full-precision table and note when the gap exceeds 1%, and says how zero-event studies act", () => {
  const html = readFileSync(path.join(root, "exact-rare-events/index.html"), "utf8");
  assert.match(html, /G\.toleranceGap\(g\) > 0\.01/);
  assert.match(html, /id="tol-note"/); assert.match(html, /id: "tbl-converged"/);
  assert.match(html, /id="zero-note"/);
  assert.match(html, /exact1_full_precision/);
});
