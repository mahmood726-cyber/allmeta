// Step 3. The rmst-ma page (its own inline script + shared/ma-core.js + qnorm-as241.js) pools rows of "label, RMST difference, SE".
// Rows come from (a) R: survRM2 on the pseudo-IPD, (b) the IPD-Meta-Pro page's own per-trial compareRMST.
'use strict';
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..', '..'), out = path.join(__dirname, 'out');
const { makePage } = require('./page_dom.cjs');
const R = JSON.parse(fs.readFileSync(path.join(out, 'r_survival.json'), 'utf8'));
const direct = JSON.parse(fs.readFileSync(path.join(out, 'page_ipdmeta_direct.json'), 'utf8'));
function pool(rowsText, method) {
  const pg = makePage(root, 'rmst-ma', /ma-core|qnorm-as241/);
  if (pg.errs.length) console.log('page script notes:', pg.errs.join('; '));
  pg.els['f-data'].value = rowsText; pg.els['f-method'].value = method; pg.els['f-method'].fire('change');
  const r = pg.ctx.window._almLastRMST();
  return { headline: pg.els['headline'].innerHTML.replace(/<[^>]+>/g, ''), res: r && { mu: r.mu, se: r.se, ciLo: r.ciLo, ciHi: r.ciHi, tau2: r.tau2, I2: r.I2, piLo: r.piLo, piHi: r.piHi }, rowsSeen: r && r.k };
}
const asRows = rows => rows.map(r => `${r.label}, ${r.diff}, ${r.se}`).join('\n');
const rowsR = (Array.isArray(R.rows) ? R.rows : [R.rows]).map(r => ({ label: r.label, diff: r.diff, se: r.se }));
const rowsPage = Object.keys(direct).map(id => ({ label: id, diff: direct[id].rmst.difference, se: direct[id].rmst.se }));
const o = { tau: R.tau, rowsFromR: rowsR, rowsFromIPDMetaPro: rowsPage, pooledByPage_rowsR: {}, pooledByPage_rowsIPDMetaPro: {} };
for (const m of ['REML', 'DL', 'PM', 'FE']) { o.pooledByPage_rowsR[m] = pool(asRows(rowsR), m); o.pooledByPage_rowsIPDMetaPro[m] = pool(asRows(rowsPage), m); }
fs.writeFileSync(path.join(out, 'page_rmst_ma.json'), JSON.stringify(o, null, 1));
console.log(JSON.stringify(o.pooledByPage_rowsR.REML), '\n', o.pooledByPage_rowsR.REML.headline);
