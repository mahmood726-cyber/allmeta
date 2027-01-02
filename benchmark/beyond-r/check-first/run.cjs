/* If one number was typed wrongly and that changed the conclusion, how many numbers must be checked before the wrong
 * one is found? shared/entry-slips.js against four orders people use without it. Rules: README.md.
 *   node run.cjs            all datasets on 4 processes, writes results.json
 *   node run.cjs --one i    one dataset, prints JSON */
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
const A = require('../../../shared/analyse-my-data.js'), S = require('../../../shared/entry-slips.js');
const HEAD = { binary: ['study', 'events1', 'n1', 'events0', 'n0'], continuous: ['study', 'm1', 'sd1', 'n1', 'm0', 'sd0', 'n0'] };
const MODES = ['none', 'cap', 'lr'], WANT = +(process.env.WANT || 25), DRAWS = 6000;
function load() {
  const out = []; let cur = null;
  for (const l of fs.readFileSync(path.join(__dirname, 'datasets.tsv'), 'utf8').split('\n')) {
    if (!l) continue;
    if (l[0] === '#') { const [id, type] = l.slice(1).split('\t'); cur = { id, type, rows: [] }; out.push(cur); } else cur.rows.push(l.split('\t'));
  }
  return out;
}
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const side = an => an.lo > 0 ? 1 : an.hi < 0 ? -1 : 0;
const pick = (r, a) => a[Math.floor(r() * a.length)];
// Typing errors made forwards (true text -> typed text), written separately from the page's backwards list.
const FWD = {
  digit(t, r) { const at = [...t].map((c, i) => /\d/.test(c) ? i : -1).filter(i => i >= 0), i = pick(r, at); let c; do c = String(Math.floor(r() * 10)); while (c === t[i]); return t.slice(0, i) + c + t.slice(i + 1); },
  swap(t, r) { const at = []; for (let i = 0; i + 1 < t.length; i++) if (/\d\d/.test(t.slice(i, i + 2)) && t[i] !== t[i + 1]) at.push(i); if (!at.length) return null; const i = pick(r, at); return t.slice(0, i) + t[i + 1] + t[i] + t.slice(i + 2); },
  twice(t, r) { const at = [...t].map((c, i) => /\d/.test(c) ? i : -1).filter(i => i >= 0), i = pick(r, at); return t.slice(0, i) + t[i] + t.slice(i); },
  dropped(t, r) { const at = [...t].map((c, i) => /\d/.test(c) ? i : -1).filter(i => i >= 0); if (at.length < 2) return null; const i = pick(r, at); return t.slice(0, i) + t.slice(i + 1); },
  point(t, r) { if (!t.includes('.')) return null; const v = Number(t); return String(Number((r() < 0.5 ? v * 10 : v / 10).toPrecision(12))); },
  sign(t, r, col, type) { return type === 'continuous' && (col === 1 || col === 4) && Number(t) !== 0 ? (t[0] === '-' ? t.slice(1) : '-' + t) : null; },
  sdAsSe(t, r, col, type, row) { return type === 'continuous' && (col === 2 || col === 5) ? (Number(t) / Math.sqrt(Number(row[col + 1]))).toFixed(2) : null; }
};
// Errors the page's list was not built for.
const OUT = {
  otherRow(t, r, col, type, row, rows) { return pick(r, rows)[col]; },
  twoDigits(t, r) { if ((t.match(/\d/g) || []).length < 2) return null; return FWD.digit(FWD.digit(t, r), r); }
};
function tab(d, rows) { return { headers: HEAD[d.type], rows, widthErrors: [] }; }
function orders(d, t, det) {
  const fx = A.toEffects(t, det, {}), an = A.analyse(fx, {}), ncol = HEAD[d.type].length - 1, per = {}, o = {};
  const st = fx.studies.map((s, i) => {
    const rest = A.analyse({ ...fx, studies: fx.studies.filter((_, j) => j !== i) }, { knha: false });
    return { row: s.row, infl: Math.abs(rest.mu - an.mu), w: 1 / (s.vi + an.tau2), z: Math.abs(s.yi - rest.mu) / Math.sqrt(s.vi + rest.tau2 + rest.se ** 2) };
  });
  const by = f => { const m = {}; st.slice().sort(f).forEach((s, i) => { m[s.row] = i; }); return (row, col) => m[row] * ncol + col; };
  o.influence = by((a, b) => b.infl - a.infl); o.weight = by((a, b) => b.w - a.w); o.outlier = by((a, b) => b.z - a.z); o.asListed = by((a, b) => a.row - b.row);
  o.N = st.length * ncol; return o;
}
function score(detail, mode) {
  const k = {}; for (const [kind, flip, lr] of detail) { const o = k[kind] || (k[kind] = [0, 0]); o[0]++; o[1] += flip * (mode === 'none' ? 1 : mode === 'cap' ? Math.min(1, lr) : lr); }
  const v = Object.values(k); return v.length ? v.reduce((a, x) => a + x[1] / x[0], 0) / v.length : 0;
}
function one(i) {
  const d = load()[i], t0 = tab(d, d.rows), det = A.detect(t0), fx0 = A.toEffects(t0, det, {}), s0 = side(A.analyse(fx0, {})), out = { id: d.id, type: d.type, k: fx0.studies.length, side: s0, half: i % 2 ? 'test' : 'dev', recs: [] };
  if (det.type !== d.type) throw new Error('type ' + d.id);
  const clean = S.run(t0, det, {}); out.cells = clean.total; out.decisive = clean.decisive;
  const usable = fx0.studies.map(s => s.row - 1), seen = {};
  for (const [fam, gen] of [['slip', FWD], ['other', OUT]]) {
    const r = rng(1000 * i + (fam === 'slip' ? 1 : 2)), kinds = Object.keys(gen); let got = 0;
    for (let n = 0; n < DRAWS && got < WANT; n++) {
      const ri = pick(r, usable), col = 1 + Math.floor(r() * (HEAD[d.type].length - 1)), kind = pick(r, kinds), truth = d.rows[ri][col];
      const typed = gen[kind](truth, r, col, d.type, d.rows[ri], d.rows); if (typed === null || Number(typed) === Number(truth) || !/^-?\d/.test(typed)) continue;
      const key = [ri, col, typed].join('|'); if (seen[key]) continue; seen[key] = 1;
      const rows = d.rows.map(x => x.slice()); rows[ri][col] = typed; const t = tab(d, rows), fx = A.toEffects(t, det, {});
      if (fx.studies.length !== fx0.studies.length || side(A.analyse(fx, {})) === s0) continue;
      got++;
      const rec = { fam, kind, ranks: {} };
      const res = S.run(t, det, { detail: true });
      for (const mode of MODES) { // the same re-runs scored three ways
        const cells = mode === 'lr' ? res.cells.map(c => ({ c })) : res.cells.map(c => ({ c, s: score(c.detail, mode) })).sort((x, y) => y.s - x.s || y.c.maxShift - x.c.maxShift || x.c.row - y.c.row || x.c.col - y.c.col);
        const at = cells.findIndex(x => x.c.row === ri + 1 && x.c.col === col); rec.ranks[mode] = (at + 1) / res.total; rec['top10_' + mode] = at < 10;
        rec.N = res.total; rec.decisive = res.decisive / res.total; rec.listed = cells[at].c.flips > 0;
      }
      const o = orders(d, t, det); for (const q of ['influence', 'outlier', 'weight', 'asListed']) { const at = o[q](ri + 1, col); rec.ranks[q] = at / o.N; rec['top10_' + q] = at <= 10; }
      rec.ranks.random = (o.N + 1) / 2 / o.N; rec.top10_random = Math.min(1, 10 / o.N);
      out.recs.push(rec);
    }
  }
  return out;
}
function summarise(all) {
  const names = [...MODES, 'influence', 'outlier', 'weight', 'asListed', 'random'], mean = a => a.reduce((x, y) => x + y, 0) / a.length, res = {};
  const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
  for (const half of ['dev', 'test']) for (const fam of ['slip', 'other']) {
    const ds = all.filter(d => d.half === half).map(d => ({ id: d.id, r: d.recs.filter(x => x.fam === fam) })).filter(d => d.r.length), recs = ds.flatMap(d => d.r), o = { datasets: ds.length, errors: recs.length, listed: mean(recs.map(x => x.listed ? 1 : 0)), decisiveShare: mean(recs.map(x => x.decisive)), orders: {} };
    // each dataset counts once
    for (const n of names) o.orders[n] = { meanShareChecked: mean(ds.map(d => mean(d.r.map(x => x.ranks[n])))), medianShareChecked: med(recs.map(x => x.ranks[n])), foundInFirst10: mean(ds.map(d => mean(d.r.map(x => +x['top10_' + n])))) };
    const r = rng(77); o.vs = {};
    for (const m of MODES) for (const b of ['influence', 'outlier', 'weight', 'asListed']) {
      const diff = ds.map(d => mean(d.r.map(x => x.ranks[m] - x.ranks[b]))), bs = []; for (let i = 0; i < 4000; i++) bs.push(mean(diff.map(() => pick(r, diff)))); bs.sort((x, y) => x - y);
      o.vs[m + ' - ' + b] = { diff: mean(diff), lo: bs[100], hi: bs[3899] };
    }
    res[half + '/' + fam] = o;
  }
  return res;
}
if (process.argv[2] === '--one') process.stdout.write(JSON.stringify(one(Number(process.argv[3]))));
else {
  const n = load().length, all = Array(n); let next = 0, live = 0;
  const go = () => { while (live < 4 && next < n) { const i = next++; live++; cp.execFile(process.execPath, [__filename, '--one', String(i)], { maxBuffer: 1e8 }, (e, so) => { if (e) throw e; all[i] = JSON.parse(so); live--; if (next < n) go(); else if (!live) { const s = summarise(all); fs.writeFileSync(path.join(__dirname, 'results.json'), JSON.stringify({ summary: s, datasets: all.map(d => ({ id: d.id, type: d.type, k: d.k, half: d.half, side: d.side, cells: d.cells, decisive: d.decisive, errors: d.recs.length })) }, null, 1) + '\n'); console.log(JSON.stringify(s, (k, v) => typeof v === 'number' ? +v.toFixed(3) : v, 1)); } }); } };
  go();
}
