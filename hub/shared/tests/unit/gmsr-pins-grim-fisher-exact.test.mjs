// Pins against fault classes from the 24 Dec 2026 audit of R gmeta 2.3-1 and scrutiny 1.0.0
// (r-package-bug-registers/gmeta_metalik_statcheck_robvis_register.md):
//   SC1  GRIM / GRIMMER by full enumeration of real data, as the scrutiny audit did (scrutiny has no defect; nor do the pages)
//   G6   Fisher's combination of p-values must not underflow to 0 (gmeta computes 1 - pchisq)
//   G1, G3, G8, G10  exact rare-events engine: scale, no result grid, one study, studies without events
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
globalThis.AlmMaCore = require(path.join(root, 'shared/ma-core.js'));
globalThis.AlmTail = require(path.join(root, 'shared/upper-tail.js'));
const HTA = require(path.join(root, 'HTA/src/engine/frontierMeta.js'));
const DC = require(path.join(root, 'shared/data-checks.js'));
const FSN = require(path.join(root, 'pubbias-tests/fsn.js'));
const G = require(path.join(root, 'shared/gmeta-exact.js'));
const det = new HTA.DataFabricationDetection();
// every way a value can be written to dp decimals: the nearest, and both neighbours at an exact half
function rounds(m, dp) { const k = 10 ** dp, x = m * k, f = Math.floor(x + 1e-9), fr = x - f; return Math.abs(fr - 0.5) < 1e-7 ? [f / k, (f + 1) / k] : [Math.round(x) / k]; }

test('SC1 GRIM: no mean of real whole-number data is rejected (n 1 to 120, scores 0 to 7, 2 decimals)', () => {
  let tot = 0; const bad = [];
  for (let n = 1; n <= 120; n++) for (let S = 0; S <= 7 * n; S++) for (const r of rounds(S / n, 2)) {
    tot++; if (!det._grimCheck(r, n, 2)) bad.push(['HTA', r, n]); if (!DC.grimOk(r, n, 2)) bad.push(['data-checks', r, n]);
  }
  assert.ok(tot > 50000); assert.equal(bad.length, 0, JSON.stringify(bad.slice(0, 5)));
});

test('SC1 GRIM: every impossible mean is flagged (n 2 to 99, 0.00 to 7.00)', () => {
  let tot = 0; const bad = [];
  for (let n = 2; n <= 99; n++) {
    const poss = new Set(); for (let S = 0; S <= 7 * n; S++) for (const r of rounds(S / n, 2)) poss.add(r.toFixed(2));
    for (let c = 0; c <= 700; c++) { const v = (c / 100).toFixed(2); if (poss.has(v)) continue; tot++;
      if (det._grimCheck(+v, n, 2)) bad.push(['HTA', v, n]); if (DC.grimOk(+v, n, 2)) bad.push(['data-checks', v, n]); }
  }
  assert.ok(tot > 30000); assert.equal(bad.length, 0, JSON.stringify(bad.slice(0, 5)));
});

test('SC1 GRIMMER: no mean/SD pair of a real sample is rejected (every multiset of n 2 to 10 scores on 1 to 5, sample SD)', () => {
  let tot = 0; const bad = [], seen = new Set();
  for (let n = 2; n <= 10; n++) {
    const c = [0, 0, 0, 0, 0];
    const rec = (i, left) => { if (i === 4) { c[4] = left; visit(); return; } for (let q = 0; q <= left; q++) { c[i] = q; rec(i + 1, left - q); } };
    const visit = () => { let s1 = 0, s2 = 0; c.forEach((q, i) => { s1 += q * (i + 1); s2 += q * (i + 1) ** 2; });
      const m = s1 / n, sd = Math.sqrt(Math.max(0, (s2 - s1 * s1 / n) / (n - 1)));
      for (const rm of rounds(m, 2)) for (const rs of rounds(sd, 2)) { const key = n + '|' + rm + '|' + rs; if (seen.has(key)) continue; seen.add(key); tot++;
        const out = det.grimmer([{ id: 'a', mean: rm, sd: rs, n }], { decimals: 2 }).results[0]; if (out.flag !== 'OK') bad.push([rm, rs, n, out.flag]); } };
    rec(0, n);
  }
  assert.ok(tot > 1500); assert.equal(bad.length, 0, JSON.stringify(bad.slice(0, 5)));
});

test('G6 Fisher pooling of very small p-values does not underflow to 0 (fail-safe N, Rosenthal with Fisher pooling)', () => {
  const r = FSN.fsn([6.5, 7.0, 6.1], [1, 1, 1], { type: 'Rosenthal', pool: 'fisher' });
  assert.ok(r.pval > 0 && r.pval < 1e-25, `combined p ${r.pval}`);
  assert.ok(Number.isFinite(r.fsnum) && r.fsnum > 0);
});

const col = (D, i) => D.map((r) => r[i]);
const AUDIT = [[1, 200, 4, 200], [0, 150, 3, 150], [2, 300, 6, 300], [1, 100, 5, 100], [0, 250, 2, 250]];

test('G3 exact rare events: results do not depend on a result grid (a log odds ratio above 1 is found, not cut at 1)', () => {
  const big = [[30, 100, 3, 100], [25, 100, 2, 100], [40, 100, 5, 100]];
  const g = G.exact1(col(big, 0), col(big, 1), col(big, 2), col(big, 3), {});
  assert.ok(g.mean > 2 && g.mean < 3.2, `median log odds ratio ${g.mean}`); assert.ok(g.ci[0] > 1.5 && g.ci[1] > 3 && Number.isFinite(g.ci[1]));
  assert.ok(g.pvalue > 0 && g.pvalue < 1e-10);
});

test('G1 exact rare events: every value is on the log odds-ratio scale and the interval contains the median', () => {
  const g = G.exact1(col(AUDIT, 0), col(AUDIT, 1), col(AUDIT, 2), col(AUDIT, 3), {});
  assert.ok(g.ci[0] < g.mean && g.mean < g.ci[1]); assert.ok(g.mean < 0, 'fewer events on treatment gives a negative log odds ratio');
  g.indiv.forEach((s) => assert.ok(s.ci[0] <= s.median && s.median <= s.ci[1]));
});

test('G8 exact rare events: one study is refused with the reason', () => {
  assert.throws(() => G.exact1([1], [200], [4], [200], {}), /at least two studies/);
});

test('G10 exact rare events (behaviour copied from gmeta, stated on the page): ten studies without events move p from 0.0028 to 0.0072', () => {
  const a = G.exact1(col(AUDIT, 0), col(AUDIT, 1), col(AUDIT, 2), col(AUDIT, 3), {});
  const dz = AUDIT.concat(Array.from({ length: 10 }, () => [0, 200, 0, 200]));
  const b = G.exact1(col(dz, 0), col(dz, 1), col(dz, 2), col(dz, 3), {});
  assert.ok(Math.abs(a.pvalue - 0.0028) < 5e-5, String(a.pvalue)); assert.ok(Math.abs(b.pvalue - 0.0072) < 5e-5, String(b.pvalue));
});
