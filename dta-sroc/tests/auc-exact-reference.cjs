// Export repository-contained examples and synthetic cases for the R quadrature check.
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const B = require('../../shared/dta-bivariate.js');
const ctx = vm.createContext({ window: {} });
vm.runInContext(fs.readFileSync(path.join(__dirname, '../example-datasets.js'), 'utf8'), ctx);
const examples = Object.fromEntries(Object.entries(ctx.window.DTA_EXAMPLES).map(([name, x]) =>
  [name, x.data.split('\n').map(line => {
    const [, tp, fp, fn, tn] = line.split(',').map(x => x.trim());
    return { tp: +tp, fp: +fp, fn: +fn, tn: +tn };
  })]));
examples.synthetic = [[80,40,20,160],[95,5,5,95],[60,30,40,170],[88,12,12,88],[70,50,30,150],[92,8,8,192],[55,45,45,155]]
  .map(([tp,fp,fn,tn]) => ({tp,fp,fn,tn}));
examples.belowCut = [[40,1,10,999],[35,2,15,998],[45,3,5,997],[30,1,20,1199],[42,2,8,1098],[38,3,12,1297]]
  .map(([tp,fp,fn,tn]) => ({tp,fp,fn,tn}));
const lines = ['case,a,b,lo,hi,auc,pauc,exact,partialExact'];
for (const [name, rows] of Object.entries(examples)) {
  for (const method of ['ml', 'reml']) {
    const f = B.fit(rows, { method });
    lines.push([`${name}-${method}`, f.srocIntercept, f.srocSlope,
      Math.max(0.01, Math.min(...f.rawFpr)), Math.min(0.99, Math.max(...f.rawFpr)),
      ...f.auc.rg, ...f.auc.exact.rg].join(','));
  }
}
fs.writeFileSync(process.argv[2], lines.join('\n') + '\n');
