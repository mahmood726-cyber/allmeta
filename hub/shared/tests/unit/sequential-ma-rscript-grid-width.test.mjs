// The exported R script of the sequential-ma page integrates the continuation density on a grid cut at mu +/- W.
// With W = 9 the cut-off mass (2 x 1.1e-19 per look, and the boundary region reaches 30 at look 1) is the same order as the
// alpha an early O'Brien-Fleming look spends (~1e-17): the script's boundaries at looks 3 and 4 of the 16-trial magnesium
// design (t from dat.egger2001, RIS 157.6916) came out 8.69716 / 8.44838 against the page's 8.69813 / 8.44850 and the
// script printed "MISMATCH 74/76". Re-run in R (webR, metafor 4.8.0) after the fix: MATCH 81/81, and with W = 14 every
// boundary agrees with the page to < 5e-8.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.window = globalThis;
const S = require('../../../../shared/sequential-ma.js');
const R = require('../../../../sequential-ma/rcheck.js');

const yi = [-0.8303483021, -1.0560526742, -1.2783398103, -0.0434851119, 0.2231435513, -2.4075199862, -1.2809338455, -1.1917027117, -0.6957479623, -2.2082744135, -2.0381598827, -0.8501509294, -0.7932306391, -0.2993398741, -1.5707884646, 0.0575872511];
const vi = [1.5550527903, 0.1714544513, 0.6530889951, 2.0434988180, 0.2392857143, 1.1496290862, 1.4250000000, 2.7598915989, 0.2874864719, 1.2313186813, 0.6095334686, 0.3824786325, 0.3917084378, 0.0214836050, 0.3295212783, 0.0010012201];

// upper tail of N(0,1) by continued fraction (accurate far out)
function upper(x) { let f = 0; for (let k = 200; k >= 1; k--) f = k / (x + f); return Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI) / (x + f); }

test('exported R script: integration grid half-width keeps the cut-off mass far below the smallest alpha spent', () => {
  let sw = 0, swy = 0; const rows = [];
  for (let i = 0; i < 16; i++) { const w = 1 / vi[i]; sw += w; swy += w * yi[i]; rows.push({ kind: 'tz', t: sw / 157.6916, z: swy / sw * Math.sqrt(sw) }); }
  const r = S.computeBoundary(rows.map(x => ({ t: x.t, z: x.z })), { alpha: 0.05, family: 'OBF', futility: false, beta: 0.2 });
  const script = R.buildRScript({ rows, ris: null, alpha: 0.05, family: 'OBF', futility: false, result: r });
  const m = /a <- max\(lo, mu - (\d+(?:\.\d+)?)\); b <- min\(hi, mu \+ (\d+(?:\.\d+)?)\)/.exec(script);
  assert.ok(m, 'grid limits not found in the exported script');
  const W = Math.min(Number(m[1]), Number(m[2]));
  // looks 1-2 use closed-form quantiles (no integration); the integrated looks start at 3
  const smallest = Math.min(...r.looks.slice(2).map(l => l.spend_alpha).filter(x => x > 0));
  const cut = 2 * upper(W);
  assert.ok(smallest < 1e-9, 'design has no far-tail look: ' + smallest);
  assert.ok(cut < 1e-6 * smallest, `grid cut at +/-${W} SD drops mass ${cut.toExponential(2)}; smallest alpha spent ${smallest.toExponential(2)}`);
});
