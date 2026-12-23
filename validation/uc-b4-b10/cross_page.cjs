// cross-network page engine (shared/cross-network-synthesis.js) on the B10 case C8 (13 seeded rows, A_vs_B)
const fs = require('fs'), path = require('path');
const X = require(path.resolve(__dirname, '../../shared/cross-network-synthesis.js'));
const yi = [-0.6759225949510854, -0.10108909090177101, -0.1735409659811267, -0.13105918175466127, -0.23635011045904963, -0.35525860499196005, -0.3688784329148107, -0.42888194379227523, -0.3293310381574871, -0.7661722732348637, -0.3280930364181253, -0.6799129739807048, -0.41917117183668395];
const vi = [0.041263682511635126, 0.041571525643812494, 0.010184161335928366, 0.007261446308111772, 0.007081375860143454, 0.014888255024561661, 0.02270553794340231, 0.025509481141343715, 0.03131036006147042, 0.028661131142871457, 0.008652985020307825, 0.007808658961439506, 0.034161797490669416];
const design = ['rct','ipd','rct','obs','obs','rct','rct','obs','ipd','ipd','ipd','obs','rct'];
const r = X.fit(yi.map((y, i) => ({ contrast: 'A_vs_B', yi: y, vi: vi[i], design: design[i] }))).contrasts.A_vs_B;
fs.writeFileSync(path.join(__dirname, 'cross_page.json'), JSON.stringify({ yi, vi, design, r }, null, 1));
console.log(JSON.stringify(r));
