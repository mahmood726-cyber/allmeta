// The four datasets (yi, vi, n, rob) used for the R comparison. Built with the page's own effect code (shared/analyse-my-data.js).
const A = require('../../../shared/analyse-my-data.js');
const EX = require('../../../analyse-my-data/examples.js');
const YUSUF = [['Balcon',14,56,15,58],['Clausen',18,66,19,64],['Multicentre',15,100,12,95],['Barber 1.4',10,52,12,47],['Norris',21,226,24,228],['Kahler',3,38,6,31],['Ledwich',2,20,3,20],['Snow 2',19,76,15,67],['Fuccella',15,106,9,114],['Briant',5,62,4,57],['Pitt',0,9,0,8],['Lombardo',8,133,11,127],['Thompson',3,48,3,49],['Hutton',0,16,0,13],['Tonkin',1,42,1,46],['Gupta',0,25,3,25],['Barber 2.1',14,221,15,228],['Yusuf',0,11,0,11],['Wilcox 1',8,259,7,129],['Wilcox 2',6,157,4,158],['CPRG',3,177,2,136]];
function fromCsv(csv, measure) { const t = A.parseTable(csv), d = A.detect(t), fx = A.toEffects(t, d, { measure });
  return fx.studies.map((s) => { const r = t.rows[s.row - 1]; const n = d.type === 'binary' ? Number(r[d.mapping.n1]) + Number(r[d.mapping.n0]) : undefined; return { label: s.label, yi: s.yi, vi: s.vi, n }; }); }
function withRob(st) { return st.map((s, i) => ({ ...s, rob: i % 4 === 0 ? 'high' : 'low' })); }
const yusufCsv = 'study,events_treatment,n_treatment,events_control,n_control\n' + YUSUF.map((r) => r.join(',').replace(/^([^,]*),/, (m, a) => a.replace(/,/g, ' ') + ',')).join('\n');
module.exports = {
  'BCG, risk ratio (13 trials)': withRob(fromCsv(EX['binary-bcg'].text, 'RR')),
  'BCG, odds ratio (13 trials)': withRob(fromCsv(EX['binary-bcg'].text, 'OR')),
  'Yusuf 1985 beta-blockers, odds ratio (21 trials, 5 with a zero cell)': withRob(fromCsv(yusufCsv, 'OR')),
  'Artificial effect/SE example (6 studies, one outlying)': withRob(fromCsv('study,yi,sei\nS1,-0.42,0.20\nS2,-0.18,0.15\nS3,-0.65,0.31\nS4,-0.05,0.12\nS5,-0.30,0.22\nS6,0.95,0.05\n')).map((s, i) => ({ ...s, n: 40 + 30 * i })),
};
