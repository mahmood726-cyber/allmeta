// Seeded synthetic meta-analysis data (mulberry32): k studies, true effect 0.3, tau 0.15, SE 0.05-0.25, two outliers.
'use strict';
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function normal(r) { return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); }
function make(k, seed) {
  const r = rng(seed || 20261223), rows = [];
  for (let i = 0; i < k; i++) { const se = 0.05 + 0.2 * r(); let te = 0.3 + 0.15 * normal(r) + se * normal(r); if (i === 1) te += 0.9; if (i === 2) te -= 0.7; rows.push({ te: +te.toFixed(6), se: +se.toFixed(6) }); }
  return rows;
}
const text = rows => rows.map((r, i) => `${r.te}, ${r.se}, S${i + 1}`).join('\n');
module.exports = { make, text };
