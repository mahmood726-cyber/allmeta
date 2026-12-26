// Writes r-cases/ (curve CSVs + cases.csv) so the claim can be checked in real R: node export-cases.mjs ; Rscript check-in-r.R
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), root = new URL('../../../', import.meta.url).pathname;
globalThis.window = undefined; require(root + 'shared/km-guyot-v1.js'); require(root + 'shared/km-total-events-calibrate.js');
const G = globalThis.AlmKmGuyot, K = globalThis.AlmKmCalibrate;
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const T = 36; fs.mkdirSync(new URL('r-cases/', import.meta.url), { recursive: true });
let rows = ['case,N,E,calibrated_tot,js_events_plain,js_events_calibrated'];
for (let c = 0; c < 8; c++) {
  const r = rng(500 + c), n = 200 + 100 * (c % 4), drop = c >= 4, ipd = [];
  for (let i = 0; i < n; i++) { const e = -30 / Math.LN2 * Math.log(1 - r()), cc = Math.min(T, drop && r() < 0.4 ? r() * T : Infinity); ipd.push(e <= cc ? { time: e, event: 1 } : { time: cc, event: 0 }); }
  const ts = [...new Set(ipd.filter(x => x.event).map(x => x.time))].sort((a, b) => a - b), sorted = ipd.slice().sort((a, b) => a.time - b.time); let s = 1, ar = n, ix = 0; const cv = [{ t: 0, s: 1 }];
  for (const t of ts) { while (ix < sorted.length && sorted[ix].time < t) { ix++; ar--; } const d = ipd.filter(x => x.time === t && x.event).length; s *= (ar - d) / ar; cv.push({ t, s }); }
  const at = (t) => { let v = 1; for (const p of cv) { if (p.t <= t) v = p.s; else break; } return v; };
  const pts = []; for (let t = 0; t <= T; t++) pts.push({ t, s: +at(t).toFixed(4) });
  const E = ipd.filter(x => x.event).length, plain = G.reconstruct(pts, [{ t: 0, n }], E, 1), cal = K.reconstructCalibrated(pts, [{ t: 0, n }], E, 1);
  fs.writeFileSync(new URL(`r-cases/curve${c + 1}.csv`, import.meta.url), 't,s\n' + pts.map(p => p.t + ',' + p.s).join('\n') + '\n');
  rows.push([c + 1, n, E, n - cal.censoredAssumed, plain.ipd.filter(x => x.event).length, cal.ipd.filter(x => x.event).length].join(','));
}
fs.writeFileSync(new URL('r-cases/cases.csv', import.meta.url), rows.join('\n') + '\n');
console.log(rows.join('\n'));
