// pc2 round 3 on crossed-ma R= and spatial: (b) an identity known matrix plus a copy of the same grouping is
// unidentifiable and is refused; (d) a distance matrix with a nonzero diagonal is refused (it was accepted, diagonal ignored).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const G = require(path.join(root, "shared/crossed-ma.js"));
const S = require(path.join(root, "crossed-ma/struct.js"));
const sp = JSON.parse(readFileSync(path.join(root, "crossed-ma/validate/spatial-reference.json"), "utf8"));

const sp1 = ["a", "b", "c", "d", "a", "b", "c", "d"];
const base = { yi: [0.1, 0.4, -0.2, 0.3, 0.5, 0.0, 0.2, -0.1], vi: Array(8).fill(0.05), columns: { sp: sp1, sp2: sp1.slice() }, method: "REML" };
const I4 = { labels: ["a", "b", "c", "d"], matrix: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]] };
const K4 = { labels: ["a", "b", "c", "d"], matrix: [[1, 0.5, 0.2, 0.1], [0.5, 1, 0.4, 0.2], [0.2, 0.4, 1, 0.3], [0.1, 0.2, 0.3, 1]] };

test("an identity (or scaled identity) matrix on one term plus a copy of the same grouping is refused", () => {
  assert.throws(() => G.fit({ ...base, terms: ["sp", "sp2"], R: { sp: I4 } }), /identity matrix \(up to scale\).*cannot be told apart/);
  assert.throws(() => G.fit({ ...base, terms: ["sp", "sp2"], R: { sp: { labels: I4.labels, matrix: I4.matrix.map((r) => r.map((x) => 2 * x)) } } }), /identity/i);
});

test("a non-identity matrix on one term plus a plain copy of the grouping is still fitted (phylogenetic plus species effect)", () => {
  const f = G.fit({ ...base, terms: ["sp", "sp2"], R: { sp: K4 }, profile: false });
  assert.equal(f.sigma2.length, 2);
});

test("a distance matrix with a nonzero diagonal is refused", () => {
  const c = sp.cases.find((q) => q.usemat), d = sp.sets[c.set], coords = d.yi.map((_, i) => c.dcols.map((k) => d[k][i]));
  const D = coords.map((a) => coords.map((b) => Math.hypot(...a.map((x, k) => x - b[k]))));
  const inp = { yi: d.yi, vi: d.vi, outer: d.region, struct: c.struct, method: c.method, test: c.test, level: 0.95, inner: d.site, dist: { labels: d.site, matrix: D } };
  S.fit(inp);   // the zero-diagonal matrix is fine
  const bad = D.map((r) => r.slice()); bad[0][0] = 0.5;
  assert.throws(() => S.fit({ ...inp, dist: { labels: d.site, matrix: bad } }), /distance of a location to itself must be 0|diagonal/i);
});
