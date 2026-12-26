const { GRID, dataset } = require('./sim.cjs'), { METHODS } = require('./methods.cjs');
for (const id of [9, 100]) { const c = GRID[id - 1], rows = dataset(c, 1); console.log(JSON.stringify(c), JSON.stringify(rows));
  for (const [n, f] of Object.entries(METHODS)) { const t = Date.now(); try { const r = f(rows); console.log(n.padEnd(14), [r.est, r.lo, r.hi].map((x) => x == null ? 'NA' : x.toFixed(4)).join(' '), r.primary || '', (Date.now() - t) + 'ms', r.est == null && r.raw ? Object.keys(r.raw).join(',') : ''); } catch (e) { console.log(n.padEnd(14), 'ERR', e.message.slice(0, 150)); } } }
