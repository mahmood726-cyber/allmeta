// the transportability page's engine (shared/transportability-v1.js) on the B4 use-case data (target BMI 31)
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../..');
globalThis.AlmMaCore = require(path.join(root, 'shared/ma-core.js'));
const T = require(path.join(root, 'shared/transportability-v1.js'));
const rows = [[-12.4,0.6,37.9],[-10.3,0.9,38.0],[-17.8,0.7,38.0],[-5.4,0.5,38.3],[-4.2,0.6,32.9],[-3.0,0.7,33.5],[-2.1,1.0,30.5],[-15.0,1.1,41.0]];
const r = T.transport({ studies: rows.map(([est, se, x]) => ({ est, se, x })), target: 31 });
fs.writeFileSync(path.join(__dirname, 'transportability_page.json'), JSON.stringify({ rows, target: 31, r }, null, 1));
console.log(JSON.stringify({ trans: r.transported, atMean: r.atTrialMean, slope: r.slope, tau2: r.tau2, q: r.q, shift: r.shift, trialMean: r.trialMean }));
