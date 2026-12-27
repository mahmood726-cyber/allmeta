// See PROTOCOL.md. node simulate.cjs <reps> <seed> <a1>   writes results-<seed>-<a1>.json; node simulate.cjs table prints all of them
const fs = require('fs'), path = require('path'), L = require('../../shared/location-scale.js'), [, , reps, seed, a1] = process.argv;
if (reps === 'table') {
  const c = {}; for (const f of fs.readdirSync(__dirname).filter((x) => /^results-/.test(x))) for (const r of JSON.parse(fs.readFileSync(path.join(__dirname, f)))) { const o = c[`${r.a1} ${r.k}`] ||= { a1: r.a1, k: r.k, n: 0, lrt: 0, wald: 0, only: 0, onlyWald: 0, noLRT: 0 }; for (const q of ['n', 'lrt', 'wald', 'only', 'onlyWald', 'noLRT']) o[q] += r[q]; }
  const pc = (x, n) => `${(100 * x / n).toFixed(1)} (${(100 * Math.sqrt(x / n * (1 - x / n) / n)).toFixed(2)})`, row = (o, t) => { const d = (o.only - o.onlyWald) / o.n, se = Math.sqrt(((o.only + o.onlyWald) / o.n - d * d) / o.n); return `| ${t} | ${o.n} | ${pc(o.lrt, o.n)} | ${pc(o.wald, o.n)} | ${(100 * d).toFixed(1)} (${(100 * se).toFixed(2)}) | ${o.noLRT} |`; };
  console.log('| Cell | Data sets | Likelihood ratio | Wald z | Difference | No LRT |\n|---|---|---|---|---|---|');
  for (const s of [0, 1]) { const A = Object.values(c).filter((o) => o.a1 === s).sort((p, q) => p.k - q.k); if (!A.length) continue; A.forEach((o) => console.log(row(o, `slope ${s}, ${o.k} studies`))); console.log(row(A.reduce((x, y) => ({ n: x.n + y.n, lrt: x.lrt + y.lrt, wald: x.wald + y.wald, only: x.only + y.only, onlyWald: x.onlyWald + y.onlyWald, noLRT: x.noLRT + y.noLRT })), `slope ${s}, all`)); }
} else {
  let st = 1000 * seed + 7 * a1 + 1; const U = () => { st = (st + 0x6D2B79F5) | 0; let t = Math.imul(st ^ (st >>> 15), 1 | st); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const N = () => Math.sqrt(-2 * Math.log(1 - U())) * Math.cos(2 * Math.PI * U()), out = [];
  for (const k of [10, 20, 40]) {
    const o = { a1: +a1, k, n: 0, lrt: 0, wald: 0, only: 0, onlyWald: 0, noLRT: 0 };
    for (let r = 0; r < reps; r++) {
      const y = [], v = [], X = []; for (let i = 0; i < k; i++) { const x = N(); v[i] = 0.02 + 0.1 * U(); X[i] = [1, x]; y[i] = 0.2 + 0.3 * x + Math.sqrt(v[i] + Math.exp(-2.5 + a1 * x)) * N(); }
      const f = L.fit(y, v, X, X), t = L.scaleTest(y, v, X, X, f), A = t.LRT !== null && t.LRT > 3.841458820694124, W = Math.abs(f.alpha[1] / f.alphaSE[1]) > 1.959963984540054;
      o.n++; o.lrt += A; o.wald += W; o.only += A && !W; o.onlyWald += W && !A; o.noLRT += t.LRT === null;
    }
    out.push(o);
  }
  fs.writeFileSync(path.join(__dirname, `results-${seed}-${a1}.json`), JSON.stringify(out, null, 1) + '\n');
}
