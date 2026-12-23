// Builds phm-reference.json from the printed output of phm-reference.R:  node phm-reference-build.mjs out.txt
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const lines = readFileSync(process.argv[2], 'utf8').split(/\r?\n/);
const out = { provenance: { script: 'dta-sroc/validate/phm-reference.R', note: 'PHM: mada::phm() as shipped. PHMX: the same code with the stopping rule at 1e-14 and up to 100000 steps. OPT: the reported log-likelihood maximised directly (nlminb, tau^2 >= 0). MADAD: madad(). Non-finite numbers are the strings "NaN", "Inf", "-Inf".' },
  data: {}, phm: [], phmx: [], opt: [], madad: [] };
let ended = false;
for (const line of lines) {
  const m = line.match(/^(ALM[A-Z]+) (.*)$/); if (!m) { if (line === 'ALMEND') ended = true; continue; }
  const [tag, rest] = [m[1], m[2].trim()];
  if (tag === 'ALMVER') { const [r, mada] = rest.split(' '); out.provenance.versions = { R: r, mada }; }
  else if (tag === 'ALMDATA') { const i = rest.indexOf(' '); out.data[rest.slice(0, i)] = JSON.parse(rest.slice(i + 1)); }
  else if (tag === 'ALMPHM' || tag === 'ALMPHMX') { const [set, control, het, ...j] = rest.split(' '); (tag === 'ALMPHM' ? out.phm : out.phmx).push(Object.assign({ set, control, hetero: het === 'TRUE' }, JSON.parse(j.join(' ')))); }
  else if (tag === 'ALMOPT') { const [set, control, het, ...j] = rest.split(' '); out.opt.push(Object.assign({ set, control, hetero: het === 'TRUE' }, JSON.parse(j.join(' ')))); }
  else if (tag === 'ALMMADAD') { const [set, control, level, method, ...j] = rest.split(' '); out.madad.push(Object.assign({ set, control, level: Number(level), method: method.replace(/_/g, ' ') }, JSON.parse(j.join(' ')))); }
  else if (tag === 'ALMEND') ended = true;
}
if (!ended) throw new Error('The R output is incomplete (no ALMEND line).');
const r = (v) => (typeof v === 'number' ? Number(v.toPrecision(15)) : Array.isArray(v) ? v.map(r) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, r(x)])) : v);
out.madad = out.madad.map(r);   // 15 significant digits are ample for the 1e-10 comparisons and keep the file small
const file = join(dirname(fileURLToPath(import.meta.url)), 'phm-reference.json');
writeFileSync(file, JSON.stringify(out) + '\n');
console.log(`${Object.keys(out.data).length} data sets, ${out.phm.length} phm fits, ${out.phmx.length} tight fits, ${out.opt.length} direct maximisations, ${out.madad.length} madad calls -> ${file}`);
