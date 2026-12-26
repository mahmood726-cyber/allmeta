// B1 use-case run: the rare-events-glmm page's own R script printed "MISMATCH 9/11" on dat.nielweise2007 (UM.FS): log OR
// R -1.2369203 vs page -1.2364935, tau2 0.31979368 vs 0.31951286. The page was right. metafor's defaults stop lme4's inner PIRLS
// iterations at tolPwrss = 1e-7, so rma.glmm's default fit is not the likelihood maximum: refitted with bobyqa, tolPwrss 1e-10,
// rhoend 1e-10 R gives -1.2364934 / 0.31951282 (webR, metafor 4.8.0, lme4 2.0-1; differences 3e-8 and 4e-8). The script now
// fits tight, as the page's UM.RS script already did; re-run: MATCH 11/11 for UM.FS and CM.AL.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.window = globalThis;
const T = require('../../../../rare-events-glmm/r-check.js');
const rows = [[0, 116, 3, 117], [1, 44, 3, 35], [2, 208, 9, 195], [0, 130, 7, 136]].map((r, i) => ({ label: 'S' + i, events_T: r[0], n_T: r[1], events_C: r[2], n_C: r[3] }));
const pg = { OR: 0.29, OR_lo: 0.17, OR_hi: 0.5, theta: -1.2, tau2: 0.3, k: 4, zero: 2, iv: { OR: 0.3, OR_lo: 0.2, OR_hi: 0.6, tau2: 0 } };
for (const model of ['UM.FS', 'CM.AL']) test(`${model}: exported script refits glmer tightly`, () => {
  const s = T.buildScript({ rows, model, page: pg });
  assert.match(s, /tolPwrss = 1e-10/); assert.match(s, /rhoend = 1e-10/);
  assert.match(s, /rma\.glmm\([^\n]*control = ctl\)/);
  assert.match(s, /model %in% c\("UM\.FS", "CM\.AL"\)/);
});
