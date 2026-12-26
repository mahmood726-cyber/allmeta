'use strict';
/* Paper's worked examples. The data are the authors' and are not stored here. Download data/data_almeida.csv and
 * data/kunc_2019.csv from github.com/itchyshin/meta-analysis_of_magnitude, then:
 *   node worked-examples.cjs <data folder> <output folder>    and fit with worked-examples.R
 * An SD of 0 (1 and 6 rows) is replaced by 1e-12 here because the authors keep those rows; the page refuses them. */
const fs = require('fs'), path = require('path'), L = require('../../effect-size-converter/lnm.js');
const [, , IN, OUT] = process.argv;
function csv(f) {
  const t = fs.readFileSync(path.join(IN, f), 'latin1').replace(/^\u00ef\u00bb\u00bf/, ''), rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += c; i++; } else q = false; } else cell += c; } else if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; } else cell += c; }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const h = rows.shift(); return rows.filter(r => r.length === h.length).map(r => Object.fromEntries(h.map((k, i) => [k, r[i]])));
}
const num = s => s === '' || s === 'NA' ? NaN : Number(s), sd = x => x === 0 ? 1e-12 : x;
const A = csv('data_almeida.csv').map(r => ({ study: r.Study, cat: r.Category, m1: num(r.m1i), sd1: num(r.sd1i), n1: num(r.n1i), m2: num(r.m2i), sd2: num(r.sd2i), n2: num(r.n2i) }));
const K = csv('kunc_2019.csv').filter(r => r['species.latin'] !== '' && r['species.latin'] !== 'NA').map(r => ({ study: r.study, cat: r['taxon.for.plot'], m1: num(r['mean.control']), sd1: num(r['sd.control']), n1: num(r['sample.size.control']), m2: num(r['mean.noise']), sd2: num(r['sd.noise']), n2: num(r['sample.size.noise.1']) })).filter(r => Number.isFinite(r.sd1));
for (const [name, D] of [['almeida', A], ['kunc', K]]) {
  const out = ['study,cat,y,yp,v,n0,N,def']; let undef = 0, fail = 0, bothZero = 0;
  for (const r of D) {
    if (r.sd1 === 0 && r.sd2 === 0) { bothZero++; continue; }       // the SMD, and so the authors' filter, drops these
    let s; try { s = L.safe({ design: 'independent', m1: r.m1, sd1: sd(r.sd1), n1: r.n1, m2: r.m2, sd2: sd(r.sd2), n2: r.n2 }); } catch (e) { fail++; console.log(name, r.study, e.message); continue; }
    if (!s.defined) undef++; if (!s.ok) { fail++; continue; }
    out.push([JSON.stringify(r.study), r.cat, s.bootMean, s.yi, s.vi, s.n0, r.n1 + r.n2, s.defined ? 1 : 0].join(','));
  }
  console.log(name, 'rows', D.length - bothZero, '| plug-in undefined', undef, '| not computed', fail, '| both SDs zero, dropped', bothZero);
  fs.writeFileSync(path.join(OUT, 'ex_' + name + '.csv'), out.join('\n') + '\n');
}
