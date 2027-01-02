'use strict';
// Simulated survival IPD for piecewise_poisson_intervals.test.cjs and its R reference: 6 trials, Weibull hazards that
// rise or fall with time (shape 0.6 to 2.2), a true log hazard ratio of -0.5, uniform censoring, and a seventh trial
// with no events in the treated arm. Deterministic (linear congruential generator).
function makeRows() {
  let s = 20270101; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const rows = [], shapes = [0.6, 0.8, 1.0, 1.4, 1.8, 2.2], ns = [120, 300, 80, 200, 500, 160];
  for (let k = 0; k < 6; k++) {
    for (let i = 0; i < ns[k]; i++) {
      const trt = i % 2, scale = 18 * Math.exp(0.15 * (k - 2.5));
      const t = scale * Math.pow(-Math.log(1 - rnd()) / Math.exp(-0.5 * trt), 1 / shapes[k]);
      const c = 6 + 36 * rnd();
      rows.push({ study: 'S' + (k + 1), treatment: trt, time: Math.round(Math.min(t, c) * 1000) / 1000 + 0.001, event: t <= c ? 1 : 0 });
    }
  }
  for (let i = 0; i < 40; i++) { const trt = i % 2; rows.push({ study: 'S7', treatment: trt, time: 5 + 20 * rnd(), event: trt === 0 && i % 8 === 0 ? 1 : 0 }); }
  return rows;
}
module.exports = { makeRows };
if (require.main === module) {
  const r = makeRows();
  require('fs').writeFileSync(require('path').join(__dirname, 'piecewise_poisson_intervals_data.csv'),
    'study,treatment,time,event\n' + r.map(q => [q.study, q.treatment, q.time, q.event].join(',')).join('\n') + '\n');
}
