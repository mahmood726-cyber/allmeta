// Head-to-head of PROTOCOL.md. Usage: node analyse.cjs data.csv htz.csv wildmeta.csv > results.json
const fs = require('fs'), path = require('path'), C = require(path.join(__dirname, '../../rve-meta/cwb.js'));
const read = f => fs.readFileSync(f, 'utf8').trim().split(/\r?\n/).slice(1).map(l => l.split(','));
const sets = new Map(), htz = new Map();
for (const r of read(process.argv[2])) {
  const v = r.map(Number), k = v[0] + '-' + v[4];
  if (!sets.has(k)) sets.set(k, { cell: v[0], m: v[1], sd: v[2], slope: v[3], rep: v[4], rows: [] });
  sets.get(k).rows.push({ cluster: v[5], yi: v[6], vi: v[7], X: [1, v[8], v[9], v[10]] });
}
for (const r of read(process.argv[3])) htz.set(r[0] + '-' + r[1], r.slice(2).map(x => x === 'NA' ? NaN : Number(x)));
const cells = {}, all = [];
let noHtz = 0, noCwb = 0, singular = 0;
for (const [k, d] of sets) {
  const h = htz.get(k);
  if (!h || h.some(x => !isFinite(x))) { noHtz++; continue; }
  let j, c;
  try { j = C.test(d.rows, [1, 2, 3], null, { draws: 1999, seed: d.rep }); c = C.test(d.rows, [1], [d.slope], { draws: 1999, seed: d.rep }); }
  catch (e) { noCwb++; continue; }
  if (j.singular) singular++;
  const o = { rej: j.p <= 0.05 + 1e-12 ? 1 : 0, rejH: h[0] <= 0.05 ? 1 : 0, cov: c.p > 0.05 + 1e-12 ? 1 : 0, covH: h[2] <= d.slope && d.slope <= h[3] ? 1 : 0, null: d.slope === 0 };
  all.push(o); (cells[d.cell] = cells[d.cell] || { m: d.m, sd: d.sd, slope: d.slope, o: [] }).o.push(o);
}
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
const pc = a => { const r = mean(a), sd = Math.sqrt(a.reduce((s, x) => s + (x - r) ** 2, 0) / a.length); return [+(100 * r).toFixed(1), +(100 * sd / Math.sqrt(a.length)).toFixed(2)]; };
const sum = o => ({ n: o.length, reject: { page: pc(o.map(x => x.rej)), htz: pc(o.map(x => x.rejH)), difference: pc(o.map(x => x.rej - x.rejH)) },
  coverage: { page: pc(o.map(x => x.cov)), cr2: pc(o.map(x => x.covH)), difference: pc(o.map(x => x.cov - x.covH)) } });
const out = { format: '[percent, MCSE]', noHtz, noCwb, dataSetsWithSingularPatterns: singular, null: sum(all.filter(x => x.null)), alternative: sum(all.filter(x => !x.null)), all: sum(all),
  cells: Object.values(cells).map(c => ({ m: c.m, sd: c.sd, slope: c.slope, ...sum(c.o) })), wildmeta: [] };
if (process.argv[4]) {
  const by = {};
  for (const r of read(process.argv[4])) (by[r[0]] = by[r[0]] || []).push(r);
  for (const rep in by) {
    const e = C.test(sets.get('4-' + rep).rows, [1, 2, 3], null, { keep: true });
    let worst = 0;                                                            // distance of each wildmeta F from the nearest enumerated F
    for (const r of by[rep]) for (const f of r[4].split(' ').map(Number)) worst = Math.max(worst, Math.min(...e.distribution.map(x => Math.abs(x - f) / Math.max(1, f))));
    out.wildmeta.push({ rep: +rep, exactP: e.p, wildmetaP: by[rep].map(r => +(+r[3]).toFixed(4)), relDiffF: Math.abs(e.F / by[rep][0][2] - 1), worstRelDiffBootF: worst });
  }
}
console.log(JSON.stringify(out, null, 1));
