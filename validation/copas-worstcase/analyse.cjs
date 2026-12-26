// Compares the page's bounds with metasens::orbbound(). Usage: node analyse.cjs <csv folder> [engine] > summary.json
const fs = require('fs'), path = require('path');
const W = require(path.resolve(process.argv[3] || path.join(__dirname, '../../copas/copas-worstcase.js')));
const dir = process.argv[2], S = 25, cells = [], tot = {};
const mu = { H1: 1.5, H2: 1, H3: 1, H4: 1, P1: 1.5, P2: 1, P3: 1, P4: 1 };
const med = a => { a = a.slice().sort((x, y) => x - y); return a.length ? (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2 : null; };
let maxCj = 0;
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.csv')).sort()) {
  const [sc, p] = f.replace('.csv', '').split('-');
  const c = { scenario: sc, p: p / 100, n: 0, skipped: 0, orbbound: 0, anySelect: 0, corrected: 0,
              cover: { orbbound: 0, anySelect: 0, corrected: 0 }, ratioAny: [], ratioCor: [] };
  for (const line of fs.readFileSync(path.join(dir, f), 'utf8').trim().split(/\r?\n/).slice(1)) {
    const v = line.split(',').map(x => x.replace(/"/g, ''));
    if (v[2] === 'NA') { c.skipped++; continue; }
    const [, N, est, se, tau2, full, cj] = v.map(Number), y = v[7].split(' ').map(Number), s = v[8].split(' ').map(Number);
    const b = W.bounds(y, s, tau2, S - N), bias = Math.abs(est - full);
    if (cj) maxCj = Math.max(maxCj, Math.abs(b.cj / cj - 1));
    const B = { orbbound: cj, anySelect: b.anySelect, corrected: b.corrected };
    c.n++;
    for (const k in B) {
      if (bias > B[k] + 1e-12) c[k]++;
      if (Math.abs(est - mu[sc]) <= B[k] + 1.959964 * se) c.cover[k]++;
    }
    if (cj) { c.ratioAny.push(b.anySelect / cj); c.ratioCor.push(b.corrected / cj); }
  }
  for (const g of [sc[0], 'all']) {
    const t = tot[g] = tot[g] || { n: 0, skipped: 0, orbbound: 0, anySelect: 0, corrected: 0, cover: { orbbound: 0, anySelect: 0, corrected: 0 }, r: [] };
    for (const k of ['n', 'skipped', 'orbbound', 'anySelect', 'corrected']) t[k] += c[k];
    for (const k in t.cover) t.cover[k] += c.cover[k];
    for (const r of c.ratioCor) t.r.push(r);
  }
  c.ratioAny = med(c.ratioAny); c.ratioCor = med(c.ratioCor); cells.push(c);
}
const pct = (x, n) => +(100 * x / n).toFixed(1), se = (x, n) => +(100 * Math.sqrt(x / n * (1 - x / n) / n)).toFixed(2);
const show = c => ({ n: c.n, skipped: c.skipped, exceed: { orbbound: pct(c.orbbound, c.n), anySelect: pct(c.anySelect, c.n), corrected: pct(c.corrected, c.n) },
  mcse: { orbbound: se(c.orbbound, c.n), corrected: se(c.corrected, c.n) },
  coverMu: { orbbound: pct(c.cover.orbbound, c.n), anySelect: pct(c.cover.anySelect, c.n), corrected: pct(c.cover.corrected, c.n) } });
console.log(JSON.stringify({ maxRelDiffOwnCjVsMetasens: maxCj,
  totals: Object.fromEntries(Object.entries(tot).map(([k, t]) => [k, { ...show(t), medianWidthCorrected: +med(t.r).toFixed(2) }])),
  cells: cells.map(c => ({ scenario: c.scenario, p: c.p, ...show(c), medianWidthAny: +c.ratioAny.toFixed(2), medianWidthCorrected: +c.ratioCor.toFixed(2) })) }, null, 1));
