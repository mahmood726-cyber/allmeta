// Loads es-plus.js exactly as the page does (vm, no browser) and scores every case with the page's own compute().
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.resolve(__dirname, '../../../effect-size-converter');
const ctx = { document: { readyState: 'loading', addEventListener() {} }, console };
ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, '../shared/effect-size-accuracy.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'es-plus.js'), 'utf8'), ctx);
const E = ctx.AlmEsPlus;
const out = {};
for (const c of require('./cases.json')) {
  try {
    const r = E.compute(c.measure, c.v);
    out[c.name] = { refused: false, yi: r.yi, vi: r.vi, sei: r.sei, lb: r.lb, ub: r.ub };
  } catch (e) { out[c.name] = { refused: true }; }
}
process.stdout.write(JSON.stringify(out, null, 1));
