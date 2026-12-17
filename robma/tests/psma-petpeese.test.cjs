// Reference (c): the PET / PEESE regression components agree with the existing pet-peese page. The engine's PET and
// PEESE likelihood y_i ~ N(b0 + b1 x_i, se_i^2) (x = se or se^2) is maximised numerically and compared with the
// weighted least-squares fit `wls()` taken verbatim from pet-peese/index.html (4 checks per corpus dataset).
"use strict";
const { test } = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const E = require("../../shared/robma-psma.js");
const C = require("./psma-compare.cjs");

const html = fs.readFileSync(path.join(__dirname, "..", "..", "pet-peese", "index.html"), "utf8");
const start = html.indexOf("function wls(xs, ys, ws) {");
const end = html.indexOf("\n    }", start);
assert.ok(start > 0 && end > start, "wls() found in pet-peese/index.html");
const wls = new Function(html.slice(start, end + 6).replace(/\r/g, "") + "\nreturn wls;")();

const fx = C.loadFixture();
for (const D of fx.datasets) {
  test(`PET and PEESE coefficients match the pet-peese page: ${D.name}`, () => {
    const w = D.sei.map(s => 1 / (s * s));
    for (const [type, x] of [["PET", D.sei], ["PEESE", D.sei.map(s => s * s)]]) {
      const ref = wls(x, D.yi, w), app = E.regML(D.yi, D.sei, type);
      assert.ok(ref.identified, type + " identified");
      assert.ok(Math.abs(app.b0 - ref.b0) <= 1e-6, `${type} intercept ${app.b0} vs ${ref.b0}`);
      assert.ok(Math.abs(app.b1 - ref.b1) <= 1e-6, `${type} slope ${app.b1} vs ${ref.b1}`);
    }
  });
}
