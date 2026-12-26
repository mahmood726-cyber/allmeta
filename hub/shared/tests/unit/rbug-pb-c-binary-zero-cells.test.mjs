// Lane C pins (allmeta pages against fault classes found in publication-bias R packages, 24 Dec 2026).
// Page: pubbias-tests, two-by-two input (main-table Egger, Peters, Harbord; the extra meta::metabias tests panel).
// Classes and the R faults they mirror:
//   P3  excluded rows   R packages that keep excluded studies in the vectors a later function reads: the page must
//                       run every test on the same kept rows (double-zero and all-events studies left out)
//   P6  direction       sign and side faults: swapping the two arms must flip every statistic and keep every p
//   P2  row order       reversing the rows must change nothing
//   P15 method          meta 8.3-0 weights the Macaskill regression by the inverse variance of the log odds ratio;
//                       the published test uses 1 / (1/events + 1/non-events). The page uses the published weights.
// Reference: rbug-pb-c-binary-zero-cells.{R,json}: three fresh sets with single-zero cells, one double-zero study
// (s8) and one all-events study (s9), run in meta 8.3-0 (webR) on the rows the page keeps; for Macaskill an
// independent weighted regression written here, with both weightings.
// Wording: on these inputs the page does not show these specific faults.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadPage } from './helpers/page-vm.mjs';
const require = createRequire(import.meta.url);
const M = require('../../../../pubbias-tests/metabias-binary.js');
const REF = JSON.parse(readFileSync(new URL('./rbug-pb-c-binary-zero-cells.json', import.meta.url), 'utf8'));
const page = loadPage('pubbias-tests/index.html', { shared: ['shared/ma-core.js', 'shared/selmodel.js'], pick: (s) => s.includes('window.__almPubBiasEngine = {') });
const E = page.ctx.__almPubBiasEngine;
const text = (rows) => rows.map((r) => r.join(', ')).join('\n');
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), msg + ': ' + a + ' vs ' + b);
function all(rows) {
  const set = E.analysisSet(true, text(rows)), mb = M.compute(set.rows).tests, v = (k) => mb[k].values;
  const eg = E.eggerGeneric(set.rows), pe = E.petersTest(set.rows), ha = E.harbordTest(set.rows);
  return { set, stats: { Egger: eg, Peters: pe, Harbord: ha, Schwarzer: v('schwarzer'), Macaskill: v('macaskill'), Deeks: v('deeks'), Pustejovsky: v('pustejovsky'), Rucker: v('rucker') } };
}
function wlsT(x, y, w) {
  const sw = w.reduce((a, b) => a + b), mx = x.reduce((a, v, i) => a + w[i] * v, 0) / sw, my = y.reduce((a, v, i) => a + w[i] * v, 0) / sw;
  let sxx = 0, sxy = 0, rss = 0; x.forEach((v, i) => { sxx += w[i] * (v - mx) ** 2; sxy += w[i] * (v - mx) * (y[i] - my); });
  const b = sxy / sxx; x.forEach((v, i) => { rss += w[i] * (y[i] - my - b * (v - mx)) ** 2; });
  return b / Math.sqrt(rss / (x.length - 2) / sxx);
}

test('P3: double-zero and all-events studies are left out once, and every test reports the same k', () => {
  assert.equal(all(REF.sets.s7).set.rows.length, 9);
  const s8 = all(REF.sets.s8), s9 = all(REF.sets.s9);
  assert.equal(s8.set.rows.length, 13); assert.equal(s8.set.excluded.length, 1);
  assert.equal(s9.set.rows.length, 5); assert.equal(s9.set.excluded.length, 1);
  for (const k of ['Schwarzer', 'Macaskill', 'Deeks', 'Pustejovsky', 'Rucker']) assert.equal(s8.stats[k].k, 13, k);
});

test('P15: Egger, Peters, Harbord, Schwarzer, Deeks, Pustejovsky and the arcsine test equal meta 8.3-0 on the kept rows', () => {
  for (const id of Object.keys(REF.sets)) {
    const s = all(REF.sets[id]).stats;
    for (const k of ['Egger', 'Peters', 'Harbord', 'Schwarzer', 'Deeks', 'Pustejovsky', 'Rucker']) {
      const st = s[k].statistic !== undefined ? s[k].statistic : s[k].t;
      close(st, REF.meta[id][k].statistic, 1e-8, id + ' ' + k + ' statistic'); close(s[k].p, REF.meta[id][k].p, 1e-8, id + ' ' + k + ' p');
    }
  }
});

test('P15: Macaskill uses the published weights 1/(1/events + 1/non-events); meta 8.3-0 has the inverse-variance value', () => {
  for (const id of Object.keys(REF.sets)) {
    const { set, stats } = all(REF.sets[id]), x = set.rows.map((r) => r.n1 + r.n2), y = set.rows.map((r) => r.te);
    const fpv = wlsT(x, y, set.rows.map((r) => 1 / (1 / (r.e1 + r.e2) + 1 / (r.n1 + r.n2 - r.e1 - r.e2)))), fiv = wlsT(x, y, set.rows.map((r) => 1 / (r.se * r.se)));
    close(stats.Macaskill.statistic, fpv, 1e-9, id + ' page against the published weights');
    close(fiv, REF.meta[id].Macaskill.statistic, 1e-8, id + ' meta 8.3-0 is the inverse-variance regression');
    assert.ok(Math.abs(fpv - fiv) > 0.05, id + ': the two weightings differ on this set, so the check can tell them apart');
  }
});

test('P6 and P2: swapping the arms flips every statistic and keeps every p; reversing the rows changes nothing', () => {
  for (const id of Object.keys(REF.sets)) {
    const rows = REF.sets[id], a = all(rows).stats, sw = all(rows.map((r) => [r[2], r[3], r[0], r[1]])).stats, rv = all(rows.slice().reverse()).stats;
    for (const k of Object.keys(a)) {
      const st = (o) => (o.statistic !== undefined ? o.statistic : o.t);
      close(st(sw[k]), -st(a[k]), 1e-9, id + ' ' + k + ' swapped statistic'); close(sw[k].p, a[k].p, 1e-9, id + ' ' + k + ' swapped p');
      close(st(rv[k]), st(a[k]), 1e-9, id + ' ' + k + ' reversed statistic'); close(rv[k].p, a[k].p, 1e-9, id + ' ' + k + ' reversed p');
    }
  }
});
