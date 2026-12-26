// node make-networks.cjs   networks.json: the five networks of validation/nma-kenward-roger with this panel's results
globalThis.AlmNmaMultiarm = require('../../shared/nma-multiarm-v1.js');
const P = require('../../nma/prediction-panel.js'), KR = require(process.env.KR_PANEL || '../../nma/small-sample-panel.js'), fs = require('fs');
const src = JSON.parse(fs.readFileSync(process.argv[2] || 'networks.json')).map(({ name, rows }) => ({ name, rows }));
for (const o of src) { const r = P.analyse(o.rows), k = KR.analyse(o.rows, { ref: r.ref }); o.treatments = r.treatments; o.page = r.contrasts.map((c) => [c.lower, c.upper]); o.plain = r.contrasts.map((c) => [c.plainLower, c.plainUpper]);
  o.kr = k.contrasts.map((c) => { const h = globalThis.AlmNmaMultiarm._dist.qtUpper(0.025, c.df - 1) * Math.sqrt(c.seKR ** 2 + k.tau2); return [c.est - h, c.est + h]; }); }
fs.writeFileSync('networks.json', JSON.stringify(src, null, 1));
