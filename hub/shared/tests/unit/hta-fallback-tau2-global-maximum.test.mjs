// The between-study variance estimators HTA keeps for when shared/ma-core.js is not loaded (frontierMeta.js
// EditorialStandards._remlTau2 / _mlTau2; performanceEngine.js FallbackExecutor and PerformanceEngine) must give the
// HIGHEST maximum of the likelihood, as the shared core does. With sampling variances that differ widely the likelihood
// of tau2 has more than one maximum, and Fisher scoring from the DerSimonian-Laird value stopped at the nearest one or
// at its iteration limit: in 600 random sets (round six of the R checks, 2 Jan 2027) 15 of 1,200 frontierMeta fits and
// 3 of 600 performanceEngine fits were below the core's likelihood, by up to 1.06. The five sets here are from that run
// (set 205: ML 0.0996 where the maximum is at 0; set 456: REML 0.00158 against 0.00802; set 452: stopped at the
// iteration limit). The page itself loads the core, so no displayed number changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const core = require('../../../../shared/ma-core.js');
const { EditorialStandards } = require('../../../../HTA/src/engine/frontierMeta.js');
const P = require('../../../../HTA/src/engine/performanceEngine.js');
const SETS = {"s205":{"yi":[-0.3785572777456163,0.6116381184829855,-3.316764325687833,0.22507449362811985],"vi":[0.00045264554482749085,0.1687362418737004,9.281797548354858,0.25483680517084695]},"s328":{"yi":[-2.4073110574906122,0.49444196351074565],"vi":[1.5624815275750976,0.027826337505461027]},"s266":{"yi":[-0.4234557090089247,0.16512407465055473,-0.17061374495603376,0.09359103692896589,0.2328527838232747,0.2700639430955036,-0.21280128300450485,0.1371310058127587,0.2668464780797895],"vi":[0.3380423381721932,0.10202042339576195,0.01753784558513458,0.07422915573766944,0.08042198711588051,0.4758468978448047,0.10632603082865298,0.11536833317888659,0.10730773657952646]},"s456":{"yi":[0.26337636709732026,-0.6477064138180629,0.17873992229166924,0.21702373742473383,-0.08536564897924556,0.1683700695814522,0.018153683175115936,0.10275549129486923,0.2864949232674472,0.29394005483889746,0.33528740801374796],"vi":[0.10514844510146934,0.35607081540960905,0.08448313405980261,0.10831295024563228,0.5386536275147806,0.10257191967863218,0.00155750725566895,0.053994415177885,0.031844626326225416,0.17869945327087647,0.03940341360469829]},"s452":{"yi":[-0.144998638843653,0.2405563270780139,0.10633046941940767,0.16750014337005137,-0.030009613983919714,0.060452783642433394,-0.4446838147536633,0.6695971536965555,0.9149127251024549,0.1909899105290425,0.011041227751810191,0.14294947484388557,0.48199552004233154,0.2938814331390333,-0.1973523665167027,-0.19248592857800992,0.39997424193879916,-0.6012073480307183,0.5501512341018963,0.048894992018481784,-0.14879896849696708,0.4033324896431688,0.3274945464377824],"vi":[0.4019398559534349,0.1384511111817787,0.13684067370360714,0.34807654119931714,0.02679141434808473,0.4259614821876898,0.38294587409088515,1.0032966059130615,0.6944296286468696,0.21646886604187138,0.04976177133699858,0.08916601443527652,0.262277542698868,0.08555996325060349,0.07557042594493221,0.04252005778517394,0.2605847668953438,0.2289096412630726,0.1897468405293014,0.05815410918864107,0.050521872085557834,0.02142882954960744,0.2600072760898718]}};
const ll = (t, y, v, reml) => { let sw = 0, swy = 0, sl = 0; for (let i = 0; i < y.length; i++) { const w = 1 / (v[i] + t); sw += w; swy += w * y[i]; sl += Math.log(v[i] + t); } const mu = swy / sw; let q = 0; for (let i = 0; i < y.length; i++) q += (y[i] - mu) ** 2 / (v[i] + t); return -0.5 * (sl + q + (reml ? Math.log(sw) : 0)); };
const same = (got, want) => (want === 0 ? got === 0 : Math.abs(got - want) <= 1e-6 * want);
const es = new EditorialStandards(), engine = Object.create(P.PerformanceEngine.prototype);
const PATHS = [
  ['frontierMeta _remlTau2', true, (y, v) => es._remlTau2(y, v).estimate],
  ['frontierMeta _mlTau2', false, (y, v) => es._mlTau2(y, v).estimate],
  ['performanceEngine FallbackExecutor reml', true, (y, v) => P.FallbackExecutor.execute('reml', { effects: y, variances: v }).tau2],
  ['performanceEngine _metaAnalysisLocal reml', true, (y, v) => engine._metaAnalysisLocal(y, v, 'reml').tau2]
];
for (const [name, reml, fn] of PATHS) {
  test(name + ' reaches the highest maximum of the likelihood (the shared core value) at every unit', () => {
    for (const [id, d] of Object.entries(SETS)) {
      const want = (reml ? core.tau2REML : core.tau2ML)(d.yi, d.vi);
      for (const c of [1e-3, 1, 1e3]) {
        const y = d.yi.map(x => x * c), v = d.vi.map(x => x * c * c), got = fn(y, v) / (c * c);
        assert.ok(ll(got, d.yi, d.vi, reml) >= ll(want, d.yi, d.vi, reml) - 1e-9, name + ' ' + id + ' unit ' + c + ': log-likelihood at ' + got + ' is below that at the core value ' + want);
        assert.ok(same(got, want), name + ' ' + id + ' unit ' + c + ': tau2 ' + got + ', shared core ' + want);
      }
    }
  });
}
test('the worker copy of the search is the same text as the one the fallback uses', () => {
  const src = require('node:fs').readFileSync(require.resolve('../../../../HTA/src/engine/performanceEngine.js'), 'utf8');
  const bodies = [...src.matchAll(/tau2GlobalMaximum(?:: function)?\(effects, variances, start, restricted\) \{([\s\S]*?)return at\(0\)\.ll >= at\(found\)\.ll \? 0 : found;/g)].map(m => m[1].replace(/\s+/g, ' '));
  assert.equal(bodies.length, 2);
  assert.equal(bodies[0], bodies[1]);
});
