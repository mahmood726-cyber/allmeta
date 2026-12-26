// Runs the component-nma page's own engines (inline stats + component-nma/cnma-multiarm.js) headlessly in node.
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.resolve(__dirname, '../..');
const html = fs.readFileSync(path.join(root, 'component-nma/index.html'), 'utf8');
const ctx = vm.createContext({ document: { getElementById: () => null } });
vm.runInContext(html.slice(html.indexOf('    // Cycle 7.1'), html.indexOf('    function run()')), ctx);
const stats = { isquared: ctx.isquared, chisqUpper: ctx.chisqUpper, normQuantile: ctx.normQuantile, pTwoSided: ctx.pTwoSided };
const M = require(path.join(root, 'component-nma/cnma-multiarm.js'));
const txt = fs.readFileSync(path.join(__dirname, 'smoking_cnma.txt'), 'utf8');
const r = M.fit(txt, { inactive: 'a', stats });
fs.writeFileSync(path.join(__dirname, 'cnma_page.csv'), M.csv(r));
console.log(M.rCall(r));
console.log('Q', r.Q_additive, r.df_Q_additive, 'tau2', r.tau2, 'I2', r.I2, JSON.stringify(r.network));
