// transported-nma page engine (shared/transported-nma-v1.js) on the B4 use-case input (6 contrasts, age, target 72)
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../..');
globalThis.window = globalThis;
globalThis.AlmMaCore = require(path.join(root, 'shared/ma-core.js'));
globalThis.AlmMultiplicativeNMA = require(path.join(root, 'shared/multiplicative-nma.js'));
const T = require(path.join(root, 'shared/transported-nma-v1.js'));
const age = [52, 55, 58, 71, 74, 76];
const con = [['A','B',0.20,0.10],['A','C',0.55,0.12],['B','C',0.30,0.11],['A','C',0.62,0.13],['B','C',0.18,0.12],['A','B',0.34,0.10]];
const studies = age.map(a => ({ cov: { age: a } }));
const rows = con.map(([a, b, y, s], i) => ({ trtA: a, trtB: b, yi: y, sei: s, study: i }));
const r = T.run({ studies, rows, treatments: ['A','B','C'], target: { age: 72 }, higherIsBetter: true });
const lg = (m) => ({ te: m.league.map(row => row.map(c => c.estimate)), se: m.league.map(row => row.map(c => c.se)), pscore: m.pScore, tau2: m.tau2 });
fs.writeFileSync(path.join(__dirname, 'transported_nma_page.json'), JSON.stringify({ ok: r.ok, w: r.transport.weights, ess: r.transport.ess, source: lg(r.source), transported: lg(r.transported) }, null, 1));
console.log(r.ok, r.transport.ess, JSON.stringify(r.transported.pScore), JSON.stringify(r.transported.league[1].map(c => c.estimate)));
