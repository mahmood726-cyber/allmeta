// Head-to-head numbers for RESULTS.md. Run: node validation/cnma-contributions/run.mjs   (writes results.json)
// Every input is in component-nma/validate/contributions-reference.json (R outputs, data shipped with netmeta).
// "Published rule" = paths of at most four comparisons, then the unassigned share spread in proportion to the flow that
// is left (Yang et al. 2026). It is re-implemented here from the paper; the authors' own code was not run.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url), dir = new URL('../../component-nma/', import.meta.url);
const M = require('../../component-nma/cnma-multiarm.js'), K = require('../../component-nma/cnma-contrib.js');
const ref = JSON.parse(readFileSync(new URL('validate/contributions-reference.json', dir), 'utf8'));
const stats = { isquared: () => ({ I2: null, lower: null, upper: null }), chisqUpper: () => NaN, normQuantile: () => 1.96, pTwoSided: () => NaN };
const fit = M.fit(ref.linde.text, { model: 'random', inactive: 'placebo', interactions: [], stats }), des = fit.design;
const out = { netmeta: ref.provenance.netmeta, netcontrib_on_component_model: ref.linde.refusal, data: 'Linde2016', contrasts: des.X.length, components: fit.comps.length, models: {} };
for (const model of ['common', 'random']) {
  const d = { X: des.X, y: des.y, studies: des.studies, comps: fit.comps, off: fit.inactive, ...des[model] }, i0 = (c) => ref.linde.comps.findIndex((q) => q.toLowerCase() === c);
  const rows = fit.comps.map((c) => {
    const r = K.contributions(d, c), short = K.decompose(r.edges, r.s, { complete: false }), rng = K.orderRange(r.edges, r.s, { orders: 50 });
    const left = short.left.reduce((a, v) => a + v, 0), miss = 1 - short.assigned;
    const spread = short.prop.map((p, i) => p + (left > 1e-9 ? miss * short.left[i] / left : 0));
    const beta = ref.linde.beta[model][i0(c)];
    return {
      component: c, comparisons: r.edges.length, unassigned_by_published_rule: Math.max(0, miss), assigned_here: r.assigned, longest_path: Math.max(...r.paths.map((p) => p.length)),
      rebuild_error_here: Math.abs(r.rebuilt - beta), largest_contribution_change_vs_published_rule: Math.max(...spread.map((p, i) => Math.abs(p - r.comparisons[i].contribution))),
      widest_order_range: Math.max(...rng.hi.map((h, i) => h - rng.lo[i])),
    };
  });
  const top = (k) => Math.max(...rows.map((r) => r[k]));
  out.models[model] = {
    components_incomplete_under_published_rule: rows.filter((r) => r.unassigned_by_published_rule > 1e-6).length,
    largest_unassigned_share: top('unassigned_by_published_rule'), largest_contribution_change: top('largest_contribution_change_vs_published_rule'),
    largest_rebuild_error_here: top('rebuild_error_here'), smallest_assigned_here: Math.min(...rows.map((r) => r.assigned_here)), widest_order_range: top('widest_order_range'), rows,
  };
}
const f = (k, v) => (typeof v === 'number' ? Number(v.toPrecision(6)) : v);
writeFileSync(new URL('results.json', import.meta.url), JSON.stringify(out, f, 1) + '\n');
for (const [m, r] of Object.entries(out.models)) { const { rows, ...s } = r; console.log(m, JSON.stringify(s, f)); rows.forEach((q) => console.log('  ', q.component.padEnd(28), JSON.stringify(Object.values(q).slice(1), f))); }
