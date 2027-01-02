// Runs the page's shared engine (shared/ma-core.js, used by proportion-ma/index.html) headlessly in node.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
global.window = global;
const core = require('../../shared/ma-core.js');
const C = core.predictionInterval ? core : (global.AlmMaCore || module.exports);
const k = 13, mu = -4.889634432646667, se = 0.3415505399256094, tau2 = 1.4247475853019607; // page JSON export, proportion-ma, logit PM, vaccinated arm
const pl = (x) => 1 / (1 + Math.exp(-x));
const pi = C.predictionInterval({ mu, se, tau2, k });
console.log(JSON.stringify({ engine: 'shared/ma-core.js predictionInterval', df_used: k - 1, t: pi.t,
  piLo_logit: pi.lo, piHi_logit: pi.hi, piLo_prop: pl(pi.lo), piHi_prop: pl(pi.hi) }, null, 1));
for (const df of [10, 11, 12]) console.log('qt(0.975,', df, ') via engine call with k =', df + 1, '->', C.predictionInterval({ mu, se, tau2, k: df + 1 }).t);
