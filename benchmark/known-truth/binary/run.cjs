// node run.cjs --from 1 --to 500 --worker 0 --of 3 --out DIR [--only gmeta_exact1] [--cells 1,2,3] [--conditions file.json]
'use strict';
const fs = require('fs'), path = require('path'), { GRID, dataset } = require('./sim.cjs'), { METHODS, SLOW } = require('./methods.cjs');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const from = +arg('from', 1), to = +arg('to', 500), w = +arg('worker', 0), of = +arg('of', 1), out = arg('out', '/home/user/kt-out'), only = arg('only', null);
const conds = arg('conditions', null) ? JSON.parse(fs.readFileSync(arg('conditions'), 'utf8')) : GRID, pick = arg('cells', null) ? arg('cells').split(',').map(Number) : null;
const names = Object.keys(METHODS).filter((n) => only ? only.split(',').includes(n) : !SLOW[n]);
fs.mkdirSync(out, { recursive: true });
const r5 = (x) => (x == null || Number.isNaN(x)) ? null : !Number.isFinite(x) ? (x > 0 ? 'Inf' : '-Inf') : Math.round(x * 1e5) / 1e5;
for (const c of conds) {
  if ((c.id - 1) % of !== w || (pick && !pick.includes(c.id))) continue;
  const file = path.join(out, `cell-${c.id}-${from}-${to}${only ? '-' + only.replace(/,/g, '+') : ''}.json`);
  if (fs.existsSync(file)) continue;
  const res = { cell: c, from, to, methods: {}, primary: [], events: [], ms: {} };
  for (const n of names) { res.methods[n] = { est: [], lo: [], hi: [], err: {} }; res.ms[n] = 0; }
  for (let rep = from; rep <= to; rep++) {
    const rows = dataset(c, rep), ev = rows.reduce((s, r) => s + r.e1 + r.e0, 0); res.events.push(ev);
    for (const n of names) {
      const M = res.methods[n], t = Date.now(); let r = null;
      if (ev === 0) M.err[rep] = 'no events in any study';
      else try { r = METHODS[n](rows); } catch (e) { M.err[rep] = String(e.message).slice(0, 80); }
      res.ms[n] += Date.now() - t;
      M.est.push(r ? r5(r.est) : null); M.lo.push(r ? r5(r.lo) : null); M.hi.push(r ? r5(r.hi) : null);
      if (n === 'suggested') res.primary.push(r ? r.primary : null);
    }
  }
  fs.writeFileSync(file, JSON.stringify(res));
}
