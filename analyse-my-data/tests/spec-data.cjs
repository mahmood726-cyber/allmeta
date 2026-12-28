// Repository example and artificial data only; no external data access.
const A = require('../../shared/analyse-my-data.js');
const EX = require('../examples.js');
function effects(text, measure) {
  const table = A.parseTable(text), det = A.detect(table);
  return A.toEffects(table, det, { measure }).studies;
}
const artificial = [-.42, -.18, -.65, -.05, -.30, .95].map((yi, i) => ({
  label: 'S' + i, yi, vi: [.20, .15, .31, .12, .22, .05][i] ** 2,
  n: 40 + 30 * i, rob: i % 4 === 0 ? 'high' : 'low'
}));
const bcg = measure => effects(EX['binary-bcg'].text, measure).map((s, i) => ({
  ...s, rob: i % 4 === 0 ? 'high' : 'low'
}));
const bt = A.parseTable(EX['binary-bcg'].text), bm = A.detect(bt).mapping;
const bcgPage = effects(EX['binary-bcg'].text, 'OR').map(s => ({
  ...s, n: Number(bt.rows[s.row-1][bm.n1]) + Number(bt.rows[s.row-1][bm.n0])
}));
const pText = 'study,events,total\nA,3,100\nB,4,90\nC,8,110\nD,95,120\nE,100,110';
module.exports = {
  artificial: { studies: artificial, minN: 100 },
  bcgRR: { studies: bcg('RR'), minN: 0 },
  bcgOR: { studies: bcg('OR'), minN: 0 },
  bcgRD: { studies: effects(EX['binary-bcg'].text, 'RD'), minN: 0 },
  bcgPage: { studies: bcgPage, minN: bcgPage.map(s=>s.n).sort((a,b)=>a-b)[3], scale: 'log' },
  proportions: { studies: effects(pText).map((s,i)=>({...s,n:[100,90,110,120,110][i]})), minN: 100, nullValue: null, scale: 'logit' },
  equalSE: { studies: [.1, .3, .5, .2, .35, .9].map((yi, i) => ({ label: 'E' + i, yi, vi: .09 })), minN: 0 }
};
