// Drives the page's engine (shared/gsdesign.js boundaries(), with the option mapping gsdesign/index.html run() uses)
// over the grid pre-declared in prereg.json and writes the page's numbers. Usage: node run-page.cjs <out.json>
const fs = require('node:fs'), path = require('node:path');
const P = JSON.parse(fs.readFileSync(path.join(__dirname, 'prereg.json'), 'utf8'));
const G = require('../../../shared/gsdesign.js');
const designs = [];
for (const fam of P.families)
  for (const power of fam.powers)
    for (const eff of P.efficacy_spending)
      for (const timing of P.timings) {
        const futs = (fam.id === 'T3' || fam.id === 'T4') ? P.futility_spending : [null];
        for (const fut of futs) {
          const id = [fam.id, 'p' + power, eff.id, fut ? fut.id : 'nofut', 'K' + timing.length, timing.map(t => +t.toFixed(4)).join('_')].join('|');
          const two = fam.id === 'T2';
          const opts = {
            alpha: two ? fam.alpha_total : fam.alpha_one_sided, infoFracs: timing, spend: eff.spend,
            param: eff.param == null ? 1 : eff.param, twoSided: two,
            futility: fut ? 'betaspend' : 'none', futSpend: fut ? fut.spend : 'obf', futParam: fut && fut.param != null ? fut.param : 1,
            binding: fam.id === 'T3', beta: 1 - power
          };
          const d = { id, family: fam.id, power, efficacy: eff, futility: fut, timing, opts };
          try {
            const b = G.boundaries(opts);
            d.upper = b.map(r => r.z_eff);
            d.lower = fut ? b.map(r => r.z_fut) : null;
            d.inflation = b.design.inflation;
            d.testType = b.design.testType;
          } catch (e) { d.error = String(e.message || e); }
          designs.push(d);
        }
      }
fs.writeFileSync(process.argv[2], JSON.stringify({ designs }));
console.log('designs', designs.length, 'page errors', designs.filter(d => d.error).length);
