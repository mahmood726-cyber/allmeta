// Merges the per-data-set output of struct-reference.R (struct-reference-raw-<set>.json) into
// struct-reference.json, and writes the panel's example data (three of the reference sets) into
// ../struct-panel.js between the EXAMPLES markers, so that the examples are the checked data.
// Run: node struct-reference-build.mjs [folder with the raw files]
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), src = process.argv[2] || here;
const order = ['berkey1998', 'ishak2007', 'kalaian1996', 'assink2016', 'hasselblad1998', 'pagliaro1992', 'senn2013', 'dogliotti2014', 'craft2003', 'obrien2003',
  'sim_un2', 'sim_cs3', 'sim_ar4', 'sim_har5', 'sim_zero3', 'sim_neg3', 'sim_tiny3', 'sim_huge3', 'sim_car4', 'sim_dup3', 'sim_small2', 'sim_diag4'];
const num = (v) => v === 'NA' || v === 'NaN' ? null : v === 'Inf' ? Infinity : v === '-Inf' ? -Infinity : v;
const fix = (o) => Array.isArray(o) ? o.map(fix) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, fix(v)])) : num(o);
const out = { versions: null, sets: {}, cases: [] };
const files = readdirSync(src).filter((f) => /^struct-reference-raw-.*\.json$/.test(f));
for (const name of order) {
  const f = files.find((x) => x === `struct-reference-raw-${name}.json`);
  if (!f) throw new Error('missing raw file for ' + name);
  const raw = JSON.parse(readFileSync(join(src, f), 'utf8'));
  out.versions = raw.versions; out.sets[name] = raw.sets[name];
  for (const c of raw.cases) { delete c.seconds; out.cases.push(fix(c)); }
}
// Infinity is not JSON: profile limits without an upper end are stored as the string "Inf"
writeFileSync(join(here, 'struct-reference.json'), JSON.stringify(out, (k, v) => v === Infinity ? 'Inf' : v === -Infinity ? '-Inf' : v) + '\n');
const table = (set, innerName, outerName) => { const d = out.sets[set]; return [outerName + ',' + innerName + ',yi,vi'].concat(d.yi.map((y, i) => [d.outer[i], d.inner[i], y, d.vi[i]].join(','))).join('\n'); };
const EX = { berkey: { text: table('berkey1998', 'outcome', 'trial'), inner: 'outcome', outer: 'trial', struct: 'UN' },
  ishak: { text: table('ishak2007', 'time', 'study'), inner: 'time', outer: 'study', struct: 'HAR' },
  hasselblad: { text: table('hasselblad1998', 'treatment', 'study'), inner: 'treatment', outer: 'study', struct: 'CS' } };
const pj = join(here, '..', 'struct-panel.js'), js = readFileSync(pj, 'utf8');
const a = js.indexOf('/*EXAMPLES*/'), b = js.indexOf('/*END-EXAMPLES*/');
if (a < 0 || b < 0) throw new Error('markers not found in struct-panel.js');
writeFileSync(pj, js.slice(0, a) + '/*EXAMPLES*/' + JSON.stringify(EX) + js.slice(b));
console.log(out.cases.length + ' cases, ' + Object.keys(out.sets).length + ' data sets');
