// node run.cjs [reps=60] [B=60] [seed=20261223]  -> results.json (seeded; parallel by setting via child processes)
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
const S = require('../../../median-to-mean/shape-sensitivity.js'), E = require('../../../median-to-mean/fivenum-estmeansd.js');
const reps = +process.argv[2] || 60, B = +process.argv[3] || 60, seed = +process.argv[4] || 20261223;
const Z = (u, rnd) => { const a = Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * u); return a; };
// truths: sampler(rnd) and true SD (analytic)
function gammaSample(k, rnd) { // Marsaglia-Tsang, k>=1
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) { let x, v; do { const u1 = rnd(), u2 = rnd(); x = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2); v = 1 + c * x; } while (v <= 0); v = v * v * v; const u = rnd(); if (Math.log(u) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v; }
}
const nrm = rnd => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
const TRUTH = {
  'normal(10,2)': { f: r => 10 + 2 * nrm(r), sd: 2, inFamily: true },
  'lognormal(sigma .5)': { f: r => Math.exp(2 + .5 * nrm(r)), sd: Math.sqrt(Math.expm1(.25) * Math.exp(4 + .25)), inFamily: true },
  'lognormal(sigma 1)': { f: r => Math.exp(1 + nrm(r)), sd: Math.sqrt(Math.expm1(1) * Math.exp(2 + 1)), inFamily: true },
  'gamma(2,1)': { f: r => gammaSample(2, r), sd: Math.sqrt(2), inFamily: true },
  'weibull(1.5,5)': { f: r => 5 * Math.pow(-Math.log(1 - r()), 1 / 1.5), sd: 5 * Math.sqrt(Math.exp(E.lgamma(1 + 2 / 1.5)) - Math.exp(2 * E.lgamma(1 + 1 / 1.5))), inFamily: true },
  'log-logistic(shape 4)': { f: r => { const u = r(); return 5 * Math.pow(u / (1 - u), 1 / 4); }, sd: 5 * Math.sqrt((Math.PI / 4) * 2 / Math.sin(2 * Math.PI / 4) - Math.pow((Math.PI / 4) / Math.sin(Math.PI / 4), 2)), inFamily: false },
  'two-normal mixture 80/20': { f: r => (r() < .8 ? 10 + 2 * nrm(r) : 18 + 3 * nrm(r)), sd: Math.sqrt(.8 * 4 + .2 * 9 + .8 * .2 * 64), inFamily: false }
};
function mulberry(a) { return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
if (process.argv[5] === 'child') {
  const [name, n, sc] = JSON.parse(process.argv[6]); const T = TRUTH[name]; const rnd = mulberry(seed + n * 7 + (sc === 'S1' ? 1 : 2) + name.length * 131);
  let cover = 0, bandCover = 0, bandRatio = [], qeIn20 = 0, wanIn20 = 0, ratios = [], valid = 0, plausN = 0;
  for (let r = 0; r < reps; r++) {
    const xs = Array.from({ length: n }, () => T.f(rnd)).sort((a, b) => a - b);
    const s = S.summaryOf(sc, xs); if (Math.min(...xs) <= 0 && false) continue;
    let res; try { res = S.analyse(s, { B, seed: seed + r }); } catch (e) { continue; }
    if (!res.plausible.length) continue; valid++; plausN += res.plausible.length;
    if (res.sdMin <= T.sd && T.sd <= res.sdMax) cover++;
    if (res.bandLo <= T.sd && T.sd <= res.bandHi) bandCover++; bandRatio.push(res.bandHi / res.bandLo);
    if (Math.abs(res.qeSd / T.sd - 1) <= .2) qeIn20++;
    const wan = E.wanSD(sc === 'S1' ? [s.min, s.median, s.max] : [s.q1, s.median, s.q3], n, sc);
    if (Math.abs(wan / T.sd - 1) <= .2) wanIn20++;
    ratios.push(res.sdRatio);
  }
  ratios.sort((a, b) => a - b);
  console.log(JSON.stringify({ truth: name, inFamily: T.inFamily, n, scenario: sc, reps: valid, rangeCoverage: cover / valid, bandCoverage: bandCover / valid, medianBandRatio: bandRatio.sort((a, b) => a - b)[Math.floor(bandRatio.length / 2)], qeWithin20: qeIn20 / valid, wanWithin20: wanIn20 / valid, medianRatio: ratios[Math.floor(ratios.length / 2)], meanPlausibleFamilies: plausN / valid }));
  process.exit(0);
}
const jobs = []; for (const name of Object.keys(TRUTH)) for (const n of [20, 100]) for (const sc of ['S1', 'S2']) jobs.push([name, n, sc]);
const out = []; let running = 0, i = 0; const maxp = +process.env.PAR || 4;
function next() {
  while (running < maxp && i < jobs.length) {
    const j = jobs[i++]; running++;
    cp.execFile(process.execPath, [__filename, reps, B, seed, 'child', JSON.stringify(j)], { maxBuffer: 1e7 }, (err, so) => { running--; if (!err) out.push(JSON.parse(so.trim().split('\n').pop())); else console.error(j, err.message); if (i >= jobs.length && !running) done(); else next(); });
  }
}
function done() {
  out.sort((a, b) => (a.truth + a.n + a.scenario).localeCompare(b.truth + b.n + b.scenario));
  fs.writeFileSync(path.join(__dirname, 'results.json'), JSON.stringify({ reps, B, seed, results: out }, null, 1));
  const m = k => out.map(o => o[k]).sort((a, b) => a - b)[Math.floor(out.length / 2)];
  console.log('median band coverage', m('bandCoverage'), 'median band ratio', m('medianBandRatio')); console.log('settings', out.length, 'median range coverage', m('rangeCoverage'), 'median QE within20', m('qeWithin20'), 'Wan within20', m('wanWithin20'), 'median ratio', m('medianRatio'));
}
next();
