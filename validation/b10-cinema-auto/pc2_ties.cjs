// pc2: count interval ends exactly (within 1e-9) on 0 / lo / hi in the fixture networks (the "ties" convention in AlmCinemaAuto.UNVERIFIED), and estimates exactly 0.
"use strict";
const fs = require('fs'), path = require('path'), dir = process.argv[2];
const P = JSON.parse(fs.readFileSync(path.join(dir, 'page_cinema.json'), 'utf8')); let n = 0, ties = 0, est0 = 0, minGap = Infinity;
for (const [id, v] of Object.entries(P)) for (const cfg of Object.values(v.cfg)) for (const c of cfg.comparisons) for (const iv of [c.ci, c.pi].filter(Boolean)) for (const e of [iv.lower, iv.upper]) {
  n++; for (const b of [0, v.range.lo, v.range.hi]) { const g = Math.abs(e - b); minGap = Math.min(minGap, g); if (g < 1e-9) ties++; } if (Math.abs(c.est) < 1e-12) est0++; }
console.log({ intervalEndsChecked: n, endsWithin1e9OfBoundary: ties, estimatesExactlyZero: est0, smallestGapToBoundary: minGap });
