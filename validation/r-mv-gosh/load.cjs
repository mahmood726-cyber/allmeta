'use strict';
// Loads the page's own functions from the bundle (verbatim text, evaluated in a vm) and runs the
// synthetic cases in inputs.json. Writes page.json. Seeded: Math.random is replaced by a fixed LCG.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.join(__dirname, '..', '..');
const bundle = fs.readFileSync(process.env.BUNDLE || path.join(root, 'Pairwiseai', 'TruthCert-PairwisePro-v1.0-bundle.html'), 'utf8');

function grab(name, kind) {
  const re = new RegExp('(^|\\n)' + (kind === 'const' ? 'const ' + name + ' = ' : 'function ' + name + '\\('));
  const m = re.exec(bundle); if (!m) throw new Error('not found: ' + name);
  const a = m.index + m[1].length;
  const b = kind === 'const' ? bundle.indexOf('{', a) : a + /\)\s*\{/.exec(bundle.slice(a)).index + bundle.slice(a).match(/\)\s*\{/)[0].length - 1;
  let d = 0;
  for (let k = b; k < bundle.length; k++) {
    if (bundle[k] === '{') d++; else if (bundle[k] === '}' && --d === 0) return bundle.slice(a, k + 1) + (kind === 'const' ? ';' : '');
  }
  throw new Error('unbalanced: ' + name);
}
let seed = 12345;
const ctx = vm.createContext({ console, Math: Object.assign(Object.create(Math), { random() { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; } }) });
ctx.window = ctx; ctx.globalThis = ctx;
for (const f of ['upper-tail.js', 'ma-core.js', 'heterogeneity-ci.js', 'stats-qt.js'])
  vm.runInContext(fs.readFileSync(path.join(root, 'shared', f), 'utf8'), ctx, { filename: f });
// inlined multilevel engine
const a0 = bundle.indexOf('// ---- shared/multilevel-reml.js, inlined unchanged'), a1 = bundle.indexOf('// ---- end of shared/multilevel-reml.js ----');
const fnames = ['resolveGenQWeights','convertToEffectSizes','getContinuityCorrection','pairwiseNonZeroOR','sum','pnorm','qnorm','dnorm','lgamma','qt','pairwiseDLCoefficient','estimateTau2_DL','estimateTau2_REML_local','estimateTau2_REML','calculatePooledEstimate','correlationStructure','varCovFromCorr','rma_mv_multivariate','multivariateMA','threeLevelMA','goshAnalysis','detectGOSHClusters','clubSandwichCR2','clubSandwichCR2Weighted','zCurveAnalysis','metaAnalyticZCurve','betaBinomialMA','calculateLogOR','calculateLogRR','calculateRD','calculateSMD','calculateMD','calculateLogitProportion','calculateArcsineProportion','calculateFreemanTukeyProportion','calculateRawProportion','convertEffectSize','calculateLnCVR'];
let code = 'var tQuantile, pooledEstimate_RE;\n' + grab('Matrix', 'const').replace(/^const /, 'var ') + '\n' + bundle.slice(a0, a1) + '\n';
const missing = [];
for (const n of fnames) { try { code += grab(n) + '\n'; } catch (e) { missing.push(n); } }
code += 'var AppState = {settings:{dataType:"hr",continuityCorrection:"constant"}}, CONFIG={CONTINUITY_CORRECTION:.5};\ntQuantile = qt; pooledEstimate_RE = calculatePooledEstimate;\n';
try { vm.runInContext(code, ctx); } catch (e) { console.error('load failed:', e.message); process.exit(2); }
if (missing.length) console.error('not extracted:', missing.join(','));

module.exports = { ctx, missing };
