// The same measures as the R script, from the JS reconstruction, on the same first 100 replicates (to put beside ipdfromkm-summary.csv).
import fs from 'node:fs'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), root = new URL('../../../', import.meta.url); globalThis.window = undefined;
require(new URL('shared/km-guyot-v1.js', root).pathname); require(new URL('km-reconstructor/km-compare.js', root).pathname);
const G = globalThis.AlmKmGuyot, C = globalThis.AlmKmCompare;
const D = JSON.parse(fs.readFileSync(new URL('cases.json', import.meta.url))); const grid = D.grid;
const km = (ipd) => { const s = ipd.slice().sort((a, b) => a.time - b.time); let n = s.length, cur = 1; const o = [{ t: 0, s: 1 }]; for (let i = 0; i < s.length;) { let j = i, d = 0; while (j < s.length && s[j].time === s[i].time) { d += s[j].event; j++; } if (d) { cur *= (n - d) / n; o.push({ t: s[i].time, s: cur }); } n -= j - i; i = j; } return o; };
const surv = (c, t) => { let s = 1; for (const p of c) { if (p.t <= t) s = p.s; else break; } return s; };
const rows = []; const m = (a) => a.reduce((x, y) => x + y, 0) / a.length;
for (const [id, cs] of Object.entries(D.cases)) { const A = { rmse: [], mae: [], maxae: [], lhr: [], ev: [] }; let fail = 0;
  for (const c of cs) { try { const rec = [0, 1].map(a => G.reconstruct(c.pts[a].map(p => ({ t: p.t, s: p.s })), c.risk[a], c.tot ? c.tot[a] : NaN, 1).ipd);
      rec.forEach((ipd, a) => { const k = km(ipd); const d = grid.map((t, i) => surv(k, t) - c.truth.km[a][i]); A.rmse.push(Math.sqrt(m(d.map(x => x * x)))); A.mae.push(m(d.map(Math.abs))); A.maxae.push(Math.max(...d.map(Math.abs))); A.ev.push(ipd.reduce((s, r) => s + r.event, 0) - c.truth.events[a]); });
      A.lhr.push(C.compare(rec[0], rec[1]).cox.beta - c.truth.logHR); } catch (e) { fail++; } }
  rows.push({ scenario: id, reps: cs.length, failures: fail, survRMSE: m(A.rmse), survMAE: m(A.mae), survMaxAE: m(A.maxae), logHR_bias: m(A.lhr), logHR_meanabs: m(A.lhr.map(Math.abs)), events_signed: m(A.ev), events_abs: m(A.ev.map(Math.abs)) }); }
console.table(rows); fs.writeFileSync(new URL('js-first100-summary.json', import.meta.url), JSON.stringify(rows, null, 1));
