function rng(seed) { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32; }
const ROBS = ['low', 'Some concerns', 'high', 'very-high', 'moderate', 'Serious', 'unclear', 'critical'];
function makeRows(seed, k, effect = -0.3) { const r = rng(seed), rows = []; for (let i = 0; i < k; i++) { const pub = new Date(Date.UTC(2018, 0, 1) + Math.floor(r() * 900) * 864e5).toISOString().slice(0, 10); const h = []; const nh = 1 + Math.floor(r() * 3); for (let j = 0; j < nh; j++) h.push({ date: new Date(Date.UTC(2018, 0, 1) + Math.floor(r() * 1400) * 864e5).toISOString().slice(0, 10), rob: ROBS[Math.floor(r() * ROBS.length)] }); rows.push({ yi: effect + (r() - 0.5) * 0.8, vi: 0.01 + r() * 0.08, published_date: pub, rob_history: h }); } return rows; }
export function run(M) {
  const o = [];
  for (let seed = 1; seed <= 80; seed++) { const rows = makeRows(seed, 4 + seed % 9, seed % 2 ? -0.25 : -0.1); const snaps = M.defaultSnapshots(rows, 60 + seed); o.push(snaps); const ser = M.poolOverTime(rows, snaps); o.push(ser);
    o.push(M.biasSensitivity(rows, '2022-12-31')); o.push(M.biasSensitivity(rows, '2021-06-30', { scales: [0, 1, 3], maxScale: 2.5, null: -0.1 }));
    o.push(M.sequentialOverlay(ser, { delta: 0.2 })); o.push(M.sequentialOverlay(ser, {})); o.push(M.sequentialOverlay(ser, { requiredInfo: 0.5 + seed, alpha: 0.1 }));
    const ok = ser.filter(s => Number.isFinite(s.mu)); if (ok.length) { try { o.push(M.updateForecast(ok[ok.length - 1], { v: 0.04 }, {}, {})); } catch (e) { o.push(String(e)); } } }
  return o;
}
