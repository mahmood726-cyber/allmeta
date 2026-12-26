// node make-datasets.cjs -> datasets.json: 120 two-arm data sets (sizes 8 to 100, some with tied times, varied horizons)
"use strict";
const fs = require("fs"), path = require("path"), S = require("./simulate.cjs"), K = require("../../km-reconstructor/rmst-diff.js");
const R = S.rng(424242), out = [];
while (out.length < 120) {
  const i = out.length, n1 = 8 + Math.floor(R() * 93), n2 = 8 + Math.floor(R() * 93), h = S.haz([0.2, 0.5, 0.8][i % 3]), r = [1, 0.6, 0.3][Math.floor(R() * 3)];
  const dig = i % 2 ? 1 : 4, mk = (n, a, b) => S.arm(n, a, b, i % 4 > 1 ? 1 : 0, R).map(x => ({ time: Math.max(0.1, +x.time.toFixed(dig)), event: x.event }));
  const a = mk(n1, h, h), b = mk(n2, h, h * r), top = K.maxTau(a, b); out.push({ a, b, tau: i % 5 === 0 ? top : +(top * (0.4 + 0.6 * R())).toFixed(3) });
}
fs.writeFileSync(path.join(__dirname, "datasets.json"), JSON.stringify(out));
