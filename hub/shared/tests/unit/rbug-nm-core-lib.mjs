// Shared inputs for the rbug-nm-core-* tests: six networks fitted in R netmeta 3.4-0 (rbug-nm-core-networks.R ->
// rbug-nm-core-networks.json) and the input transformations a result must not depend on.
import { readFileSync } from 'node:fs';
export const ROOT = new URL('../../../../', import.meta.url);
export const read = f => readFileSync(new URL(f, ROOT), 'utf8');
export const R = JSON.parse(readFileSync(new URL('./rbug-nm-core-networks.json', import.meta.url), 'utf8'));
export const IDS = Object.keys(R);
export const rowsOf = id => { const d = R[id].data; return d.studlab.map((s, i) => ({ study: s, t1: d.treat1[i], t2: d.treat2[i], est: d.TE[i], se: d.seTE[i] })); };
const rng = seed => { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
export const scale = (rows, s) => rows.map(r => ({ ...r, est: r.est * s, se: r.se * s }));
export const shuffle = (rows, seed) => { const u = rng(seed), a = rows.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(u() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const flip = (rows, seed) => { const u = rng(seed); return rows.map(r => (u() < 0.5 ? { ...r, t1: r.t2, t2: r.t1, est: -r.est } : r)); };
export const flipAll = rows => rows.map(r => ({ ...r, t1: r.t2, t2: r.t1, est: -r.est }));
export const variants = rows => ({ plain: rows, reversed: rows.slice().reverse(), shuffled: shuffle(rows, 7), flipped: flip(rows, 3), allFlipped: flipAll(rows), flippedShuffled: shuffle(flip(rows, 5), 9) });
export const twoArmOnly = id => { const rows = rowsOf(id), c = {}; rows.forEach(r => (c[r.study] = (c[r.study] || 0) + 1)); return rows.filter(r => c[r.study] === 1); };
export const rel = (a, b, floor = 1e-300) => Math.abs(a - b) / Math.max(Math.abs(b), floor);
// the largest difference seen, with where it was seen, so a failure names the input
export function tracker() {
  const worst = {};
  return { worst, bump(k, v, info) { if (!(v <= (worst[k]?.v ?? -1))) worst[k] = { v, info }; },
    over(limits) { return Object.entries(limits).filter(([k, lim]) => !worst[k] || !(worst[k].v <= lim)).map(([k, lim]) => `${k}: ${worst[k] ? worst[k].v + ' at ' + worst[k].info : 'never compared'} (limit ${lim})`); } };
}
