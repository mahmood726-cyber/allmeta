// Builds pool-medians-reference.json from the output of pool-medians-reference.R, and writes the panel's example
// data (rows of the package data sets) into ../pool-medians.js.
//   node pool-medians-reference-build.mjs out.txt
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const f = process.argv[2];
if (!f) { console.error('give the R output file'); process.exit(2); }
const txt = fs.readFileSync(f, 'utf8');
if (!/^ALMPMDONE$/m.test(txt)) { console.error('no ALMPMDONE line, the R run did not finish'); process.exit(1); }
const t = { ALMPMINFO: [], ALMPMSET: [], ALMPMPOOL: [], ALMPMWRAP: [], ALMPMCDSET: [], ALMPMCD: [], ALMPMSVSET: [], ALMPMSV: [], ALMPMEX: [] };
const scalar = new Set(['id', 'weighted', 'norm.approx', 'coverage.prob', 'error', 'warning', 'est', 'lb', 'ub', 'cov.level', 'method', 'level', 'var', 'tausq', 'estimand', 'se', 'tau2', 'k', 'QE', 'I2', 'name', 'source',
  'possible', 'T', 'coverage', 'r.upper.index', 'r.coverage', 'max.coverage', 'R', 'metamedian', 'Hmisc', 'metafor']);
const tidy = (o) => { for (const k of Object.keys(o)) { const v = o[k]; if (v && !Array.isArray(v) && typeof v === 'object') tidy(v); else if (scalar.has(k) && Array.isArray(v) && v.length === 1) o[k] = v[0]; } return o; };   // R prints every vector as an array
for (const line of txt.split(/\r?\n/)) { const m = /^(ALMPM[A-Z]+) (.*)$/.exec(line); if (m && t[m[1]]) t[m[1]].push(tidy(JSON.parse(m[2]))); }
if (Object.entries(t).some(([, a]) => !a.length)) { console.error('incomplete R output'); process.exit(1); }
const rows = (a) => '[\n' + a.map((r) => JSON.stringify(r)).join(',\n') + '\n]';
const examples = Object.fromEntries(t.ALMPMEX.map((e) => [e.name, { source: e.source, text: e.lines.join('\n') }]));
const body = '{\n"generator": "quantile-ma/validate/pool-medians-reference.R",\n"versions": ' + JSON.stringify(t.ALMPMINFO[0]) + ',\n'
  + '"note": "sets: study values yi and weights wi. pool: metamedian::pool.med(yi[, wi], norm.approx, coverage.prob) per set (est, lb, ub, cov.level, or the error R stops with); for the exact interval, own = the sign-test interval written out in the R script (T, lb, ub, coverage), the position of the upper limit pool.med takes (r.upper.index, counted from the smallest) and the continuous-distribution benchmark coverage of the interval pool.med returns (r.coverage). Both own coverage values assume independent study values from a common continuous distribution; actual coverage can differ for ties or discrete populations. wrapper: metamedian(data, median_method) on the package data. cdsets / cd: data and results of metamedian(median_method = \\"cd\\") (yi, vi per study, pooled est, jackknife var, t interval, tausq). survivalsets / survival: metamedian_survival(), yi and sei per study and the metafor::rma.uni fit (REML with threshold 1e-12). examples: rows of the package data as text for the panel. NA is null.",\n'
  + '"sets": ' + rows(t.ALMPMSET) + ',\n"pool": ' + rows(t.ALMPMPOOL) + ',\n"wrapper": ' + rows(t.ALMPMWRAP) + ',\n"cdsets": ' + rows(t.ALMPMCDSET) + ',\n"cd": ' + rows(t.ALMPMCD) + ',\n"survivalsets": ' + rows(t.ALMPMSVSET) + ',\n"survival": ' + rows(t.ALMPMSV)
  + ',\n"examples": ' + JSON.stringify(examples, null, 1) + '\n}\n';
JSON.parse(body);
fs.writeFileSync(path.join(here, 'pool-medians-reference.json'), body);
const js = path.join(here, '..', 'pool-medians.js'); let src = fs.readFileSync(js, 'utf8');
const block = '/*EXAMPLES*/\n  api.EXAMPLES = ' + JSON.stringify(Object.fromEntries(Object.entries(examples).map(([k, v]) => [k, v.text]))) + ';\n  /*END EXAMPLES*/';
src = /\/\*EXAMPLES\*\/[\s\S]*?\/\*END EXAMPLES\*\//.test(src) ? src.replace(/\/\*EXAMPLES\*\/[\s\S]*?\/\*END EXAMPLES\*\//, () => block) : src.replace('/*EXAMPLES*/', () => block);
fs.writeFileSync(js, src);
console.log(Object.entries(t).map(([k, a]) => k + ' ' + a.length).join(', '), 'bytes', body.length);
