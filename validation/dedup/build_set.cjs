"use strict";
// One set per process: candidate pairs, features and truth.  node build_set.cjs <csv dir> <work dir> <Set>
const L = require("./lib.cjs"), [dir, work, set] = process.argv.slice(2), t0 = Date.now();
console.log(JSON.stringify({ ...L.buildSet(dir, set, work), sec: (Date.now() - t0) / 1000 }));
