// node simulate.cjs [reps=10000] [out=results-sim.json]  -- fixed in PREREG.md
"use strict";
const fs = require("fs"), path = require("path"), K = require("../../km-reconstructor/rmst-diff.js");
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const CUT = 0.4, area = (h, t) => (1 - Math.exp(-h * t)) / h;
// piecewise exponential: hazard h1 to CUT, then h2
const draw = (h1, h2, R) => { const e = -Math.log(1 - R()); return e < h1 * CUT ? e / h1 : CUT + (e - h1 * CUT) / h2; };
const truth = (h1, h2) => area(h1, CUT) + Math.exp(-h1 * CUT) * area(h2, 1 - CUT);
const haz = p => -Math.log(1 - p), effects = { null: [1, 1], ph: [0.6, 0.6], delayed: [1, 0.4] };
function arm(n, h1, h2, cens, R) {
  const a = []; for (let i = 0; i < n; i++) { const t = draw(h1, h2, R), c = Math.min(1.5, cens ? -Math.log(1 - R()) / haz(0.3) : 1.5); a.push({ time: Math.min(t, c), event: t <= c ? 1 : 0 }); } return a;
}
module.exports = { rng, arm, haz, effects };
if (require.main === module) {
  const reps = +(process.argv[2] || 10000), out = path.resolve(process.argv[3] || path.join(__dirname, "results-sim.json")), res = []; let si = 0;
  const med = a => { a.sort((x, y) => x - y); return a[a.length >> 1]; };
  for (const n of [15, 25, 50, 100]) for (const p of [0.2, 0.5, 0.8]) for (const e of Object.keys(effects)) for (const cens of [0, 1]) {
    const R = rng(31000 + 17 * si++), h = haz(p), [r1, r2] = effects[e], D = truth(h * r1, h * r2) - truth(h, h), hit = { survRM2: 0, cloglog: 0, asin: 0 }, rej = { survRM2: 0, cloglog: 0, asin: 0 }, w = [];
    let used = 0, short = 0, noEvent = 0, noEventHit = 0;
    for (let r = 0; r < reps; r++) {
      const a = arm(n, h, h, cens, R), b = arm(n, h * r1, h * r2, cens, R), x = K.difference(a, b, 1);
      if (!x.ok) { short++; continue; }
      if (x.refused) { noEvent++; if (Math.abs(x.diff - D) <= 1.959963984540054 * x.se) noEventHit++; continue; }
      used++; const y = K.difference(a, b, 1, "asin").ci;
      for (const [m, c] of [["survRM2", x.wald], ["cloglog", x.ci], ["asin", y]]) { if (c[0] <= D && D <= c[1]) hit[m]++; if (c[0] > 0 || c[1] < 0) rej[m]++; }
      w.push((x.ci[1] - x.ci[0]) / (x.wald[1] - x.wald[0]));
    }
    const f = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v / used]));
    res.push({ n, events: p, effect: e, censored: cens ? 0.3 : 0, diff: D, reps, used, lastTimeBeforeTau: short, noEvent, survRM2CoverageWhenNoEvent: noEvent ? noEventHit / noEvent : null, coverage: f(hit), rejectNoDifference: f(rej), medianWidthRatio: med(w) });
    fs.writeFileSync(out, JSON.stringify(res, null, 1)); const z = res[res.length - 1]; console.log(n, p, e, cens, used, JSON.stringify(z.coverage), z.medianWidthRatio.toFixed(3), noEvent, z.survRM2CoverageWhenNoEvent);
  }
}
