// nma-survival-nph: the page's own script + shared/nma-survival-nph.js + shared/nma-multiarm-v1.js, driven through its controls.
'use strict';
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..', '..'), out = path.join(__dirname, 'out');
const { makePage } = require('./page_dom.cjs');
const exampleText = [
  "s1, A, 1, 40, 1000", "s1, B, 1, 30, 1000", "s2, A, 1, 45, 900", "s2, C, 1, 20, 900", "s3, B, 1, 28, 850", "s3, C, 1, 22, 800",
  "s1, A, 2, 20, 800", "s1, B, 2, 35, 800", "s2, A, 2, 25, 700", "s2, C, 2, 30, 700", "s3, B, 2, 33, 650", "s3, C, 2, 24, 600"].join('\n');
// second, larger network: 4 treatments, one three-arm study, 3 intervals; SYNTHETIC numbers written for this check
const net2 = [];
const S = { w1: ['A', 'B', 'C'], w2: ['A', 'B'], w3: ['A', 'D'], w4: ['B', 'C'], w5: ['C', 'D'], w6: ['A', 'C'], w7: ['B', 'D'] };
let seed = 20261223; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
for (const iv of [1, 2, 3]) for (const [st, trts] of Object.entries(S)) for (const t of trts)
  net2.push(`${st}, ${t}, ${iv}, ${Math.round(15 + rnd() * 50 + (t === 'A' ? 15 : 0))}, ${Math.round(600 + rnd() * 600)}`);
const cases = { example: exampleText, synthetic_4trt_3arm: net2.join('\n') };
const outAll = {};
for (const [name, text] of Object.entries(cases)) for (const [model, tm] of [['fe', 'DL'], ['re', 'DL'], ['re', 'REML']]) {
  const pg = makePage(root, 'nma-survival-nph', /nma-multiarm-v1|nma-survival-nph\.js|page-local/);
  const e = pg.els; e['data'].value = text; e['model'].value = model; e['tau-method'].value = tm; e['cc'].value = '0.5'; e['cc-to'].value = 'all'; e['reference'].value = '';
  e['run'].fire('click');
  const st = pg.ctx.window.__almNphLast;
  if (!st) { console.log(name, model, tm, 'NO RESULT', e['note'].textContent); continue; }
  const j = JSON.parse(JSON.stringify({ rows: st.rows, opts: st.opts, res: st.res }));
  outAll[`${name}|${model}|${tm}`] = j;
  console.log(name, model, tm, 'globalRef', j.res.globalRef, 'intervals', j.res.intervalIds.join(','), 'warnings', (j.res.warnings || []).join(';'), pg.errs.join(';'));
}
fs.writeFileSync(path.join(out, 'page_nma_survival.json'), JSON.stringify(outAll, null, 1));
