// Inputs for the multilevel-ma likelihood-panel R comparison (see _multilevel_lik_gen.mjs). Shared by the
// generator and hub/shared/tests/unit/b2-multilevel-likelihood.test.mjs so both read the same rows.
//   - every multilevel metadat configuration of the pinned extras corpus (multilevel-ma/validate/plus-corpus),
//     except dat.berkey1998 / dat.berkey1998r (bivariate outcomes, not a nesting) and the two largest
//     (dat.mccurdy2020, dat.moura2021/dat: over 1,600 rows, too slow for the webR reference);
//   - two subsets (first studies of dat.konstantopoulos2011 and dat.assink2016);
//   - the page's example rows and multilevel-ma/tests/fixtures/mlma-tiny.csv;
//   - the synthetic edge cases of hub/shared/tests/fixtures/multilevel-ma-rpar/input.json that the
//     REML extras use (boundary estimates, few clusters, one cluster).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
export const sources = {
  corpus: 'multilevel-ma/validate/plus-corpus/corpus-plus.json',
  rpar: 'hub/shared/tests/fixtures/multilevel-ma-rpar/input.json',
  page: 'multilevel-ma/index.html',
  tiny: 'multilevel-ma/tests/fixtures/mlma-tiny.csv',
};
export const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const EXCLUDE = new Set(['dat.berkey1998', 'dat.berkey1998r', 'dat.mccurdy2020', 'dat.moura2021/dat']);
const strip = (rows) => rows.map((r) => ({ cluster: String(r.cluster), y: r.y, v: r.v }));
function firstStudies(rows, n) {
  const keep = [...new Set(rows.map((r) => String(r.cluster)))].slice(0, n);
  return rows.filter((r) => keep.includes(String(r.cluster)));
}
// The page's own reading: study, effect, SE per line (as parse() in index.html); v = SE^2.
export function pageRows(text) {
  return text.trim().split(/\n/).map((l) => l.split(',').map((s) => s.trim()))
    .filter((a) => a[0] && Number.isFinite(parseFloat(a[1])) && parseFloat(a[2]) > 0)
    .map((a) => ({ cluster: a[0], y: parseFloat(a[1]), v: parseFloat(a[2]) * parseFloat(a[2]) }));
}
export function cases() {
  const corpus = JSON.parse(read(sources.corpus)), out = [];
  for (const [id, rows] of Object.entries(corpus)) if (!EXCLUDE.has(id)) out.push({ id, rows: strip(rows) });
  out.push({ id: 'subset.konstantopoulos2011.first4', rows: firstStudies(strip(corpus['dat.konstantopoulos2011']), 4) });
  out.push({ id: 'subset.assink2016.first5', rows: firstStudies(strip(corpus['dat.assink2016']), 5) });
  const html = read(sources.page), m = html.match(/<textarea id="src"[^>]*>([\s\S]*?)<\/textarea>/);
  out.push({ id: 'page.example', rows: pageRows(m[1]) });
  out.push({ id: 'fixture.mlma-tiny', rows: pageRows(read(sources.tiny).split(/\n/).slice(1).join('\n')) });
  for (const c of JSON.parse(read(sources.rpar)).cases) if (c.reml) out.push({ id: 'rpar.' + c.id, rows: strip(c.rows) });
  return out;
}
