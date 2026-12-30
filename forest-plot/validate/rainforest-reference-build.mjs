// Builds rainforest-reference.json from the output of rainforest-reference.R (one file, or one per data set).
//   node rainforest-reference-build.mjs out.txt [more.txt ...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const files = process.argv.slice(2);
if (!files.length) { console.error('give the R output file(s)'); process.exit(2); }
let versions = null, sets = null, rma = null, breaks = null; const cases = [], seen = new Set();
for (const f of files) {
  const txt = fs.readFileSync(f, 'utf8');
  if (!/^ALMRFDONE /m.test(txt)) { console.error('no ALMRFDONE line in ' + f + ', the R run did not finish'); process.exit(1); }
  for (const line of txt.split(/\r?\n/)) {
    const m = /^(ALMRF[A-Z]+) (.*)$/.exec(line); if (!m || m[1] === 'ALMRFDONE') continue;
    const o = JSON.parse(m[2]);
    if (m[1] === 'ALMRFINFO') versions = o; else if (m[1] === 'ALMRFSETS') sets = o; else if (m[1] === 'ALMRFRMA') rma = o; else if (m[1] === 'ALMRFBREAKS') breaks = o;
    else if (m[1] === 'ALMRFCASE') { if (seen.has(o.id)) { console.error('case twice: ' + o.id); process.exit(1); } seen.add(o.id); cases.push(o); }
  }
}
if (!versions || !sets || !rma || !breaks || !cases.length) { console.error('incomplete R output'); process.exit(1); }
// Size. The R output is about 12 MB; what is stored is cut down without losing what the tests compare:
//  - tick is one number per call (R holds it once per row, all equal); labels, ci.y and diamond.group repeat other fields;
//  - x and se are left out where they are the data themselves (standard and study_only display);
//  - calls with a random-effects method: the values metaviz plots are kept to 10 significant digits (they depend on
//    metafor's default stopping rule and are compared at 1e-3), the interval text for "DL" only; "tight" is kept in full;
//  - common-effect calls: "tight" is left out (nothing is iterated);
//  - raindrop polygons: per-row summaries for the calls whose rows are the data (standard / study_only, FE), sums over
//    all rows otherwise; every polygon point for three calls;
//  - random-effects calls also drop xmin, xmax, ymin, ymax (they follow from x, se and relw);
//  - ylabels is left out without subgroups, where it is the study labels in the order given, then "Summary";
//  - a thick forest call holds the same rows as the rainforest call with the same settings: after checking that they are
//    equal, the shared fields are left out and "rows" names the rainforest call;
//  - warnings are kept for the calls on the "ratio" set, counted otherwise.
const FULL = new Set(['mozart5/rain/standard/FE/g/detail/0.1', 'mozart5/rain/standard/FE/g/detail/0.5', 'two/rain/standard/FE/u']);
const r10 = (v) => (Array.isArray(v) ? v.map(r10) : typeof v === 'number' ? Number(v.toPrecision(10)) : v);
for (const c of cases) {
  if (c.warnings) { if (c.set !== 'ratio') { c['n.warnings'] = c.warnings.length; delete c.warnings; } else c.warnings = c.warnings.map((w) => w.replace(/^.*Caused by warning: ! /, '')).filter((w, i, a) => a.indexOf(w) === i); }
  if (c.error) continue;
  if (c.tick.some((t) => Math.abs(t - c.tick[0]) > 1e-12)) { console.error('ticks differ within ' + c.id); process.exit(1); } c.tick = c.tick[0];
  const s = sets[c.set], literal = c.type === 'standard' || c.type === 'study_only', fe = c.method === 'FE';
  if (literal) { if (c.x.some((v, i) => v !== s.es[i]) || c.se.some((v, i) => v !== s.se[i])) { console.error('rows are not the data in ' + c.id); process.exit(1); } delete c.x; delete c.se; }
  for (const k of ['labels', 'ci.y', 'diamond.group']) delete c[k];
  if (!/\/exp$/.test(c.id)) delete c['ci.header'];
  if (fe) delete c.tight; else { for (const k of ['xmin', 'xmax', 'ymin', 'ymax']) delete c[k]; for (const k of ['x', 'se', 'relw', 'diamond.x', 'xlim', 'tick']) if (c[k] !== undefined) c[k] = r10(c[k]); if (c.method !== 'DL') delete c['ci.text']; }
  if (!c.grouped) { const want = (c.type === 'summary_only' ? [] : s.labels).concat(c.type === 'study_only' ? [] : ['Summary']); if (JSON.stringify(want) !== JSON.stringify(c.ylabels)) { console.error('row labels are not the study labels in ' + c.id); process.exit(1); } delete c.ylabels; }
  if (!c.drops) continue;
  if (literal && fe) { for (const d of c.drops) { delete d['sum.support']; if (!FULL.has(c.id)) for (const k of ['support', 'height', 'seg', 'seg.min', 'seg.fill', 'seg.n']) delete d[k]; } }
  else { const t = { n: 0, nseg: 0, 'sum.abs': 0, 'sum.min': 0 }; for (const d of c.drops) for (const k of Object.keys(t)) t[k] += d[k]; c['drops.total'] = fe ? t : r10(t); delete c.drops; }
}
// polygons that R gave identically in another stored call are not repeated: the study_only display has the polygons of
// the standard display, a call with another colour has the polygons of the Blues call and other colours
const byId0 = new Map(cases.map((c) => [c.id, c])), GEO = ['n', 'nseg', 'lo', 'hi', 'h', 'sum.abs', 'sum.min'];
for (const c of cases) { if (!c.drops) continue;
  if (c.type === 'study_only') { const t = byId0.get(c.id.replace('/study_only/', '/standard/')); if (c.drops.some((d, i) => GEO.concat(['fill.first', 'fill.peak']).some((k) => d[k] !== t.drops[i][k]))) { console.error('study_only polygons differ: ' + c.id); process.exit(1); } delete c.drops; c['drops.as'] = t.id; }
  else if (/\/col\//.test(c.id)) { const t = byId0.get(c.id.replace(/\/col\/.*$/, ''));
    if (c.drops.some((d, i) => GEO.some((k) => d[k] !== t.drops[i][k]))) { console.error('polygons differ with colour: ' + c.id); process.exit(1); }
    c.drops = c.drops.map((d) => ({ 'fill.first': d['fill.first'], 'fill.peak': d['fill.peak'] })); c['drops.as'] = t.id; } }
const SHARED = ['x', 'se', 'ID', 'xmin', 'xmax', 'relw', 'ylabels', 'ybreaks', 'xbreaks', 'xlabels', 'xlim', 'ylim', 'diamond.x', 'diamond.y', 'ci.text', 'ci.header', 'tight', 'tick'];
const byId = new Map(cases.map((c) => [c.id, c]));
for (const c of cases) { if (c.variant !== 'thick' || c.error) continue; const t = byId.get(c.id.replace('/thick/', '/rain/')); if (!t || t.error) continue;
  if (SHARED.some((k) => JSON.stringify(c[k]) !== JSON.stringify(t[k]))) { console.error('thick and rain rows differ: ' + c.id); process.exit(1); }
  for (const k of SHARED) delete c[k]; c.rows = t.id; }
const order = Object.keys(sets); cases.sort((a, b) => order.indexOf(a.set) - order.indexOf(b.set));
const palettes = {}; for (const p of ['Blues', 'Greys', 'Oranges', 'Greens', 'Reds', 'Purples']) { palettes[p] = versions[p]; delete versions[p]; }
const body = '{\n"generator": "forest-plot/validate/rainforest-reference.R",\n"versions": ' + JSON.stringify(versions) + ',\n'
  + '"note": "Per call of metaviz::viz_rainforest() or viz_thickforest() on data.frame(es, se) of a set (labels and subgroups as in sets): x, se, ID, xmin, xmax, relw = the rows of the plot as R holds them (estimate, standard error, row position, interval, relative weight; x and se are left out where they are the data, that is for the standard and study_only display); tick = half-length of the estimate tick; diamond.x / diamond.y = corner points of the summary diamonds (all left corners, all top corners, all right corners, all bottom corners); xlim, ylim = axis limits; xbreaks, xlabels, ybreaks, ylabels = the axis as ggplot2 builds it; drops (rainforest, calls whose rows are the data and method FE) = per row the polygon R draws: n points, nseg shading segments, lo / hi = its extent, h = its highest point, sum.abs = sum of |height| over its points, sum.min = sum of the per-segment shading values, fill.first / fill.peak = colour of the first and of the darkest segment; for three calls also every point (support, height, seg) and every segment (seg.min, seg.fill, seg.n); drops.total (other rainforest calls) = n, nseg, sum.abs and sum.min summed over the rows; ymin, ymax (thick forest) = the bars; bar.fill = their colour; ci.text = the interval column of annotate_CI = TRUE, in the order rows then summaries (ci.header = its heading, kept for the exp calls); error = the call stopped with this message; n.warnings = number of warnings (their text is kept for the ratio set); tight (random-effects methods) = summaries from metafor::rma.uni() with tau^2 iterated to convergence (es, se, tau2 per subgroup in alphabetical order; x, xse = the rows of a cumulative or leave-one-out display). In calls with a random-effects method the plotted values are stored to 10 significant digits, without xmin / xmax / ymin / ymax, and ci.text for method DL only. ylabels is left out without subgroups (study labels in the order given, then Summary). drops.as = id of the call whose polygons R gave identically (study_only display: all of drops; other colours: everything but the two colours); rows (thick forest calls) = id of the rainforest call with the same settings, whose row fields (x, se, ID, xmin, xmax, relw, axes, diamonds, ci.text, tight, tick) R gave identically and are not repeated.",\n'
  + '"palettes": ' + JSON.stringify(palettes) + ',\n"rma_with_moderator": ' + JSON.stringify(rma) + ',\n"x_breaks": ' + JSON.stringify(breaks) + ',\n"sets": ' + JSON.stringify(sets) + ',\n'
  + '"cases": [\n' + cases.map((c) => JSON.stringify(c)).join(',\n') + '\n]\n}\n';
fs.writeFileSync(path.join(here, 'rainforest-reference.json'), body);
console.log('cases', cases.length, 'errors', cases.filter((c) => c.error).length, 'bytes', body.length);
