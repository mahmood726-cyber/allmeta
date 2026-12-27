// Assemble metaplus-reference.json from the per-run JSON files that metaplus-reference.R writes
// (one file per data set and random-effects type): node build-reference.mjs <folder with the *.json files>
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
const dir = process.argv[2]; const out = [];
for (const f of readdirSync(dir).filter(f => f.endsWith('.json')).sort()) out.push(JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')));
const keep = ['case', 'random', 'yi', 'sei', 'mods', 'll', 'AIC', 'BIC', 'coef', 'results', 'ncol', 'outlier', 'profile_mu', 'profile_z'];
writeFileSync(new URL('./metaplus-reference.json', import.meta.url), JSON.stringify({
  generator: 'CRAN metaplus 1.0-10 with bbmle 1.0.26 sourced from CRAN (webR, R 4.5.1); see metaplus-reference.R',
  fits: out.map(o => Object.fromEntries(keep.filter(k => k in o).map(k => [k, o[k]])))
}));
console.log(out.length, 'fits');
