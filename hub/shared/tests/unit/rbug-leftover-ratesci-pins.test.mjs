// Pins: effect-size-converter, rare-events-glmm, fragility, TruthCert1 and grade-sof run on the fault inputs of ratesci
// 1.1.1 (R package fault bench, 26 Dec 2026): unequal arms, a treatment effect that changes sign between studies, an
// all-events arm, zero cells, very rare events and exchanged arms. Expected numbers are metafor 4.8-0 in webR (R 4.5.1)
// or closed form, not taken from the pages. The pages do not show these specific faults on the tested inputs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { loadPage } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const at = p => new URL('../../../../' + p, import.meta.url);
const near = (a, b, tol, what) => assert.ok(typeof a === 'number' && Math.abs(a - b) <= tol, `${what}: ${a}, R ${b}`);
const Z = 1.959963984540054;
// events and totals: a, n1, c, n2
const MAIN = [[10, 20, 10, 40], [20, 100, 20, 40], [30, 60, 30, 200], [12, 100, 12, 30]];
const EDGE = [[7, 7, 0, 11], [10, 10, 3, 29], [5, 56, 0, 29]];
const swap = rows => rows.map(([a, n1, c, n2]) => [c, n2, a, n1]);

test('effect-size-converter: all-events arm, zero cell and very rare events equal metafor::escalc; exchanged arms change the sign only', () => {
  const ctx = { document: { readyState: 'loading', addEventListener() {} }, console };
  ctx.window = ctx; vm.createContext(ctx);
  for (const f of ['shared/effect-size-accuracy.js', 'effect-size-converter/es-plus.js']) vm.runInContext(readFileSync(at(f), 'utf8'), ctx);
  const cases = [
    [[7, 7, 0, 11], { OR: [5.8435444170, 4.2202898551], RR: [3.1135153092, 1.925], RD: [0.8958333333, 0.0106517651] }],
    [[5, 3e5, 2, 3e5], { OR: [0.916300732, 0.7000066667], RR: [0.9162907319, 0.6999933333], RD: [1e-5, 7.77767037e-11] }],
    [[0, 1e5, 3, 1e5], { OR: [-1.945940149, 2.285734286] }],
  ];
  for (const [[a, n1, c, n2], want] of cases) for (const [m, [yi, vi]] of Object.entries(want)) {
    const r = ctx.AlmEsPlus.compute(m, { ai: a, bi: n1 - a, ci: c, di: n2 - c }), s = ctx.AlmEsPlus.compute(m, { ai: c, bi: n2 - c, ci: a, di: n1 - a });
    near(r.yi, yi, 1e-9 * Math.max(Math.abs(yi), 1e-3), m + ' yi'); near(r.vi, vi, 1e-9 * vi + (vi > 1e-3 ? 1e-10 : 0), m + ' vi');
    near(s.yi, -r.yi, 1e-12, m + ' exchanged'); near(s.vi, r.vi, 1e-12 * r.vi, m + ' exchanged variance');
  }
});

test('rare-events-glmm: conditional and unconditional fits equal metafor, and exchanged arms change the sign only', () => {
  const G = require('../../../../shared/rare-events-glmm.js');
  const rows = d => d.map(([a, n1, c, n2], i) => ({ label: 'S' + i, events_T: a, n_T: n1, events_C: c, n_C: n2 }));
  const f = G.fitUMFS(rows(MAIN));
  near(f.theta, -0.0315561213, 2e-6, 'UM.FS'); near(f.se_theta, 0.7467946002, 2e-5, 'its SE'); near(f.tau2, 2.0244611228, 1e-4, 'tau2');
  const RARE = [[5, 3e5, 2, 3e5], [0, 1e5, 3, 1e5], [2, 3e5, 0, 3e5]], g = G.fitUMFS(rows(RARE));
  near(g.theta, 0.26436996, 1e-5, 'very rare events'); near(g.tau2, 1.20634029, 2e-5, 'its tau2');
  for (const m of ['UM.FS', 'CM.AL', 'CM.EL', 'UM.RS']) {
    const a = G.fitModel(m, rows(MAIN)), b = G.fitModel(m, rows(swap(MAIN)));
    assert.ok(a.ok && b.ok, m);
    near(b.theta, -a.theta, 1e-5, m + ' exchanged'); near(b.tau2, a.tau2, 1e-4, m + ' exchanged tau2');
  }
  const e = G.fitUMFS(rows(EDGE));        // no finite maximum: refused with a reason, not a number
  assert.equal(e.ok, false); assert.ok(String(e.error || e.message || e.reason).length > 10);
});

test('fragility: pooled OR, RR and RD equal metafor, exchanged arms mirror them, and k = 2 has a prediction interval', () => {
  const F = require('../../../../shared/fragility.js');
  if (!globalThis.AlmMaCore) globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
  const cols = d => [d.map(r => r[0]), d.map(r => r[1] - r[0]), d.map(r => r[2]), d.map(r => r[3] - r[2])];
  const p = (d, m, pi) => F._pool(...cols(d), m, false, pi);
  for (const [m, b, se] of [['OR', -0.0330405274, 0.9161023468], ['RR', -0.0481741546, 0.6294448154], ['RD', 0.0036520498, 0.1857235882]]) {
    const r = p(MAIN, m), s = p(swap(MAIN), m);
    near(r.mu, b, 1e-9, m); near((r.ciHi - r.ciLo) / 2 / Z, se, 1e-9, m + ' SE');
    near(s.mu, -r.mu, 1e-12, m + ' exchanged'); near(s.ciLo, -r.ciHi, 1e-12, m + ' exchanged limit');
  }
  const two = p(MAIN.slice(0, 2), 'OR', true);
  near(two.mu, -0.1782152316, 1e-9, 'k = 2'); near(two.piLo, -26.7763189, 1e-6, 'k = 2 PI'); near(two.piHi, 26.4198885, 1e-6, 'k = 2 PI');
});

test('TruthCert1: DL, REML and PM pools of the odds ratio equal metafor, also with the arms exchanged', () => {
  const { ctx: c } = loadPage('Truthcert1/TruthCert-PairwisePro-v1.0-production.html', { shared: ['shared/upper-tail.js', 'shared/ma-core.js',
    'shared/heterogeneity-ci.js', 'Truthcert1/app.min.js'], pick: s => s.includes('function pairwiseStudyYears('), globals: { Plotly: {}, performance: { now: () => 0 } } });
  const set = (k, v) => vm.runInContext(`AppState.settings.${k}=${JSON.stringify(v)}`, c);
  const eff = d => { set('dataType', 'binary'); set('effectMeasure', 'OR'); return c.pwUsable(c.convertToEffectSizes(d.map(([a, n1, x, n2], i) =>
    ({ index: i, name: 'S' + i, valid: true, events_t: a, n_t: n1, events_c: x, n_c: n2 })), 'OR')); };
  for (const [sg, d] of [[1, MAIN], [-1, swap(MAIN)]]) for (const [m, b, se, t2] of [['DL', -0.0330405274, 0.9161023468, 3.1502806874],
    ['REML', -0.0326336973, 0.8557295961, 2.7227077282], ['PM', -0.0326062429, 0.8522103716, 2.6986852372]]) {
    const es = eff(d), y = es.map(e => e.yi), v = es.map(e => e.vi), t = c.estimateTau2(y, v, m).tau2, p = c.calculatePooledEstimate(y, v, t);
    near(t, t2, 2e-5, m + ' tau2'); near(p.theta, sg * b, 1e-7, m); near(p.se, se, 2e-6, m + ' SE');
  }
});

test('grade-sof: a hazard ratio uses its own formula, and an impossible value is refused with a reason', () => {
  const html = readFileSync(at('grade-sof/index.html'), 'utf8');
  const c = vm.createContext({});
  vm.runInContext(html.slice(html.indexOf('    function normaliseRiskCommas('), html.indexOf('    function gradeCompute(')), c);
  const f = (effectType, assumed, effect, ciLo, ciHi) => c.correspondingRiskDetail({ effectType, assumed, effect, ciLo, ciHi });
  assert.equal(f('HR', '40%', '0.7', '0.5', '1').text, '301 per 1,000 (225 to 400)');       // 1 - 0.6^0.7, 1 - 0.6^0.5
  assert.equal(f('OR', '50%', '0.5', '0.25', '1').text, '333 per 1,000 (200 to 500)');
  assert.equal(f('RD', '20%', '-0.05', '-0.1', '0').text, '150 per 1,000 (100 to 200)');
  for (const a of [['RR', '40%', '3', '2', '4'], ['RD', '20%', '-0.3', '-0.4', '-0.2'], ['OR', '20%', '-0.5', '0.2', '1'], ['MD', '20%', '1', '0', '2']]) {
    const r = f(...a); assert.equal(r.text, null, a.join()); assert.match(r.why, /^Cannot compute/);
  }
});
