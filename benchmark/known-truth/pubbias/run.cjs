// allmeta engines on the datasets of the published benchmark (PublicationBiasBenchmark release 2026.3, Zenodo), scored
// beside the R results stored in the release.  node run.cjs --dgm Stanley2017 --dir <unzipped files> --out results-Stanley2017.json
'use strict';
const fs = require('fs'), path = require('path'), S = (f) => require(path.join(__dirname, '../../../shared', f));
const MA = S('ma-core.js'), TF = S('trimfill.js'), SM = S('selmodel.js'), UW = S('uwls.js');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const dgm = arg('dgm'), dir = arg('dir'), out = arg('out'), maxRep = +arg('reps', 1000), w = +arg('worker', 0), of = +arg('of', 1);
const Z = 1.959963984540054;
function csv(file) { // simple reader: the release's files quote strings and have no embedded newlines
  const L = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean), split = (l) => { const o = []; let c = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { o.push(c); c = ''; } else c += ch; } o.push(c); return o; };
  const h = split(L[0]); return { h, rows: L.slice(1).map(split) };
}
const num = (x) => x === 'NA' || x === '' || x === 'NaN' ? NaN : x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : +x;
const ENGINES = { // allmeta engine -> the release's method it is set up to match (settings of the R package's method files)
  RMA: (y, v) => { const f = MA.pool(y, v, { method: 'REML', knha: true }); return [f.mu, f.ciLo, f.ciHi]; },
  trimfill: (y, v) => { const f = TF.trimAndFill(y, v, { method: 'REML', side: 'left', knha: true }); return [f.mu, f.ciLo, f.ciHi]; },
  'SM-3PSM': (y, v) => { const f = SM.fit(y, v, { steps: [0.025], method: 'ML' }); return [f.mu, f.mu - Z * f.se, f.mu + Z * f.se]; },
  WLS: (y, v) => { const f = UW.uwls(y, v); return [f.mu != null ? f.mu : f.est, f.ciLo != null ? f.ciLo : f.lo, f.ciHi != null ? f.ciHi : f.hi]; },
};
const condFile = fs.readdirSync(dir).find((f) => /conditions\.csv$/.test(f)), C = csv(path.join(dir, condFile));
const conds = C.rows.map((r) => Object.fromEntries(C.h.map((k, i) => [k, r[i]])));
// R results: method -> condition -> repetition -> [est, lo, hi, converged]
const R = {};
for (const m of Object.keys(ENGINES)) {
  const f = path.join(dir, `${dgm}__results__${m === 'RMA' ? 'RMA-default' : m === 'trimfill' ? 'trimfill-default' : m === 'WLS' ? 'WLS-default' : m}.csv`); if (!fs.existsSync(f)) continue;
  const t = csv(f), ix = (n) => t.h.indexOf(n), a = ix('estimate'), b = ix('ci_lower'), c = ix('ci_upper'), d = ix('convergence'), e = ix('condition_id'), g = ix('repetition_id'); R[m] = {};
  for (const r of t.rows) { (R[m][r[e]] = R[m][r[e]] || {})[r[g]] = [num(r[a]), num(r[b]), num(r[c]), r[d] === 'TRUE']; }
}
function scorer(truth) { const s = { n: 0, ok: 0, sum: 0, sq: 0, cov: 0, width: 0 }; s.add = (r) => { s.n++; if (!r || !isFinite(r[0])) return; const ci = isFinite(r[1]) && isFinite(r[2]); s.ok++; s.sum += r[0] - truth; s.sq += (r[0] - truth) ** 2; if (ci) { s.ci = (s.ci || 0) + 1; s.cov += r[1] <= truth && truth <= r[2] ? 1 : 0; s.width += r[2] - r[1]; } };
  s.done = () => ({ n: s.n, converged: s.ok / s.n, bias: s.sum / s.ok, rmse: Math.sqrt(s.sq / s.ok), coverage: s.cov / (s.ci || NaN), width: s.width / (s.ci || NaN) }); return s; }
const res = [];
for (const c of conds) {
  if ((+c.condition_id - 1) % of !== w || +c.condition_id < +arg('fromCond', 1)) continue;
  const f = path.join(dir, `${dgm}__data__${c.condition_id}.csv`); if (!fs.existsSync(f)) continue;
  const t = csv(f), iy = t.h.indexOf('yi'), is = t.h.indexOf('sei'), ir = t.h.indexOf('repetition_id'), reps = {};
  for (const r of t.rows) { const k = r[ir]; if (+k > maxRep) continue; (reps[k] = reps[k] || { y: [], v: [] }).y.push(+r[iy]); reps[k].v.push((+r[is]) ** 2); }
  const truth = +c.mean_effect, row = { condition: c, methods: {} };
  for (const [m, fn] of Object.entries(ENGINES)) {
    const a = scorer(truth), b = scorer(truth), both = { n: 0, maxDiff: 0, over1e4: 0, over1e2: 0, onlyAllmeta: 0, onlyR: 0, aBetter: 0, rBetter: 0 }, t0 = Date.now();
    for (const [k, d] of Object.entries(reps)) {
      let x = null; try { if (d.y.length < 3) throw new Error('fewer than 3'); x = fn(d.y, d.v); } catch (e) { x = null; }
      const y = R[m] && R[m][c.condition_id] && R[m][c.condition_id][k], yOK = y && y[3] && isFinite(y[0]), xOK = x && isFinite(x[0]);
      a.add(x); b.add(yOK ? y : null);
      if (xOK && yOK) { const df = Math.abs(x[0] - y[0]); both.n++; both.maxDiff = Math.max(both.maxDiff, df); if (df > 1e-4) { both.over1e4++; if (Math.abs(x[0] - truth) < Math.abs(y[0] - truth)) both.aBetter++; else both.rBetter++; } if (df > 1e-2) both.over1e2++; }
      else if (xOK) both.onlyAllmeta++; else if (yOK) both.onlyR++;
    }
    row.methods[m] = { allmeta: a.done(), R: b.done(), same: both, ms: Date.now() - t0 };
  }
  res.push(row); if (res.length % 5 === 0) { fs.writeFileSync(out, JSON.stringify(res)); console.log('conditions done', res.length); }
}
fs.writeFileSync(out, JSON.stringify(res));
