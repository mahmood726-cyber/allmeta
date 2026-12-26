// Pins: nma, poth, component-nma, nma-global-inconsistency and nmi run on the fault inputs of rnmamod 0.5.1 and
// crossnma 1.3.1 (R package fault bench, 26 Dec 2026). Expected numbers are closed form: the data are exact, so every
// estimate is known, and the standard errors are written out here.
//   RN5       an arm order that flips the sign of a contrast of a multi-arm trial
//   RN2, C1   results that depend on which treatment is the reference
//   RN8, C6   ranking that is reversed, or that ignores the direction setting
//   RN9, C7   an effect modifier shift applied twice, to the limits only, or cancelled
//   RN11, C2  results attached to the wrong comparison unless rows are sorted
//   RN18      rounding or cut-offs that break small units
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const near = (a, b, tol, what) => assert.ok(typeof a === 'number' && Math.abs(a - b) <= tol, `${what}: ${a}, expected ${b}`);
const Z = 1.959963984540054;
const D = { P: 0, A: -1, B: -2.5, C: -0.4 };

// ---------- nma ----------
const nma = loadPage('nma/index.html', { shared: ['shared/nma-multiarm-v1.js', 'nma/example-datasets.js'], pick: s => s.includes('__almNmaCompute'),
  globals: { alm: new Proxy({ analysisLifecycle: f => f }, { get: (t, k) => (k in t ? t[k] : () => ({})) }) } });
const nmaText = ([x, y, z], u = 1) => {
  const r = (s, a, b, se) => `${s},${a},${b},${(D[b] - D[a]) * u},${se * u}`;
  return ['study,t1,t2,est,se', r('m', x, y, 0.5), r('m', x, z, 0.5), r('m', y, z, 0.5), r('s1', 'P', 'A', 0.4), r('s2', 'B', 'P', 0.4),
    r('s3', 'A', 'B', 0.4), r('s4', 'C', 'P', 0.3)].join('\n');
};
// Variance of a contrast among P, A, B: Laplacian weights, three-arm trial 1/(1.5 x 0.25) per pair, two-arm trials
// 1/0.16 per pair, all pairs equal to w: variance = 2 / (3 w).
const sePAB = Math.sqrt(2 / (3 * (1 / (1.5 * 0.25) + 1 / 0.16)));
const seOf = (a, b) => (a === 'C' || b === 'C' ? Math.sqrt(0.09 + (a === 'P' || b === 'P' ? 0 : sePAB ** 2)) : sePAB);
test('nma: exact effects and their SEs for every arm order, reference and unit', () => {
  for (const o of ['PAB', 'PBA', 'APB', 'ABP', 'BPA', 'BAP']) for (const ref of ['P', 'A', 'B', 'C']) for (const u of [1, 1e-4, 1e4]) {
    const r = nma.ctx.__almNmaCompute(nmaText(o, u), ref);
    assert.equal(r.error, undefined);
    for (const t of 'PABC') if (t !== ref) {
      near(r.fe.est[t].d / u, D[t] - D[ref], 1e-9, `${o} ref ${ref} unit ${u}: ${t}`);
      near(r.fe.est[t].se / u, seOf(t, ref), 1e-9, `${o} ref ${ref} unit ${u}: SE ${t}`);
    }
  }
});
test('nma: the ranking table and the league table on the page follow the direction setting', () => {
  for (const [dir, order] of [['desirable', 'BACP'], ['undesirable', 'PCAB']]) for (const ref of ['P', 'B']) {
    for (const [k, v] of Object.entries({ 'f-data': nmaText('BAP'), 'f-ref': ref, 'f-model': 'fe', 'f-dir': dir, 'f-scale': 'log', 'f-tau': 'DL', 'f-ci': 'classic' })) nma.el(k).value = v;
    nma.fire('f-ref', 'change');
    const names = [...nma.el('sucra-host').innerHTML.matchAll(/<div class="sucra-row"><div>([^<]*)</g)].map(m => m[1]).join('');
    assert.equal(names, order);
    const rows = nma.el('league-host').innerHTML.split('<tr><th>').slice(1).map(x => text('<th>' + x));
    const [lo, hi] = [-1 - Z * sePAB, -1 + Z * sePAB].map(x => x.toFixed(3));
    assert.ok(rows.find(x => x.startsWith('A —')).endsWith(`-1.000 [${lo}, ${hi}]`), rows.join('\n'));  // A versus P
  }
});

// ---------- component-nma, both panels ----------
const cnmaHtml = readFileSync(new URL('../../../../component-nma/index.html', import.meta.url), 'utf8');
const cn = vm.createContext({ document: { getElementById: () => null } });
vm.runInContext(cnmaHtml.slice(cnmaHtml.indexOf('    // Cycle 7.1'), cnmaHtml.indexOf('    function run()')), cn);
const COMP = { drug: -0.5, ex: -0.2, edu: 0.3 };
const eff = a => (a === 'control' ? 0 : a.split('+').reduce((s, c) => s + COMP[c], 0));
const CROWS = [['drug', 'control', 0.1], ['drug+ex', 'control', 0.12], ['ex', 'control', 0.1], ['edu', 'drug', 0.11], ['drug+edu', 'ex', 0.2]];
test('component-nma: exact component effects whichever arm is written first, in any row order and unit', () => {
  let se0;
  for (const flip of [0, 31, 9, 22]) for (const rev of [false, true]) for (const u of [1, 1e-4]) {
    const lines = CROWS.map(([a, b, s], i) => ((flip >> i) & 1 ? `${b} | ${a} | ${(eff(b) - eff(a)) * u} | ${s * u}` : `${a} | ${b} | ${(eff(a) - eff(b)) * u} | ${s * u}`));
    if (rev) lines.reverse();
    const r = cn.cnmaResults(cn.parse(lines.join('\n'), 'control'), { inactive: 'control', model: 'common', complex: ['drug+ex+edu'], compare: [['drug+edu', 'ex']] });
    for (const c of r.compRows) near(c.e / u, COMP[c.name], 1e-9, c.name);
    near(r.complexRows[0].e / u, -0.4, 1e-9, 'drug+ex+edu');
    near(r.compareRows[0].e / u, 0, 1e-9, 'drug+edu v ex');
    near(r.Q, 0, 1e-15, 'Q');
    const se = r.compRows.map(c => c.se / u);
    se0 = se0 || se;
    se.forEach((x, i) => near(x, se0[i], 1e-10, 'SE'));
  }
});
test('component-nma, multi-arm panel: a three-arm trial gives the same exact effects in every arm order', () => {
  const M = require('../../../../component-nma/cnma-multiarm.js');
  let se0;
  for (const [x, y, z] of [['control', 'drug', 'ex'], ['ex', 'drug', 'control'], ['drug', 'control', 'ex']]) {
    const r = (s, a, b, se) => `${s} | ${a} | ${b} | ${eff(a) - eff(b)} | ${se}`;
    const txt = ['study | treat1 | treat2 | TE | seTE', r('m', x, y, 0.5), r('m', x, z, 0.5), r('m', y, z, 0.5), r('t', 'drug+ex', 'control', 0.2), r('w', 'edu', 'drug', 0.3)].join('\n');
    const f = M.fit(txt, { inactive: 'control', stats: cn });
    for (const c of f.common.components) near(c.est, COMP[c.name], 1e-9, c.name);
    const se = f.common.components.map(c => c.se);
    se0 = se0 || se; se.forEach((v, i) => near(v, se0[i], 1e-10, 'SE'));
  }
});

// ---------- nma-global-inconsistency ----------
test('nma-global-inconsistency: Q and p do not change with row direction, row order or unit, and a multi-arm design is refused', () => {
  const g = loadPage('nma-global-inconsistency/index.html', { pick: s => s.includes('__almNgiLoad') });
  const R = [['P', 'A', 0.4, 0], ['P', 'B', 0.4, 0], ['A', 'B', 0.4, 1.5], ['P', 'C', 0.3, 0], ['P', 'A', 0.3, 0.2]];
  // Two P-A trials 0.2 apart: Q within = 0.04 / (0.16 + 0.09). Loop: pooled P-A is 0.2 x 0.64 off, so the loop is off by 1.5 + 0.128.
  const within = 0.04 / 0.25, vPA = 1 / (1 / 0.16 + 1 / 0.09), between = (1.5 + 0.2 * vPA / 0.09) ** 2 / (0.16 + 0.16 + vPA);
  for (const flip of [0, 1, 5, 31, 18]) for (const rev of [false, true]) for (const u of [1, 1e-5, 1e4]) {
    const lines = R.map(([a, b, s, x], i) => { const e = (D[b] - D[a] + x) * u; return (flip >> i) & 1 ? `${b},${a},${-e},${s * u}` : `${a},${b},${e},${s * u}`; });
    if (rev) lines.reverse();
    g.ctx.__almNgiLoad(lines.join('\n'));
    const r = g.ctx._almLastNgi();
    near(r.full.Q, within, 1e-9, 'Q within'); near(r.dQ, between, 1e-8, 'Q between'); assert.equal(r.dDf, 1);
  }
  g.ctx.__almNgiLoad('P,A,-1,.5,PAB\nP,B,-2.5,.5,PAB\nA,B,-1.5,.5,PAB\nP,A,-1,.4,PA');
  assert.equal(g.ctx._almLastNgi(), null);
  assert.match(g.el('lr-result').innerHTML, /multi-arm/);
});

// ---------- poth ----------
test('poth: a reversed ranking has the same precision, and the table lists the best treatment first', () => {
  const P = require('../../../../shared/poth.js'), s = [0.1, 0.5, 0.9];
  const want = 12 * 2 / 4 * (0.16 + 0 + 0.16) / 3;
  near(P.poth(s).poth, want, 1e-12, 'POTH'); near(P.poth(s.map(x => 1 - x)).poth, want, 1e-12, 'reversed');
  assert.deepEqual(P.sucraFromRankProbs([[1, 0, 0], [0, 1, 0], [0, 0, 1]]), [1, 0.5, 0]);
  const pg = loadPage('poth/index.html', { shared: ['shared/poth.js'], pick: x => x.includes('AlmPOTH.poth(') });
  pg.el('data').value = '0.1, X\n0.5, Y\n0.9, Z'; pg.fire('data', 'input');
  const out = [...pg.html.matchAll(/id="([\w-]+)"/g)].map(m => text(pg.el(m[1]).innerHTML || '')).join(' ');
  assert.ok(out.indexOf('Z') >= 0 && out.indexOf('Z') < out.indexOf('Y') && out.indexOf('Y') < out.lastIndexOf('X'), out.slice(0, 400));
});

// ---------- nmi ----------
test('nmi: effects at the target modifier value are shifted once, lie in their intervals, and do not depend on reference or row order', () => {
  const N = require('../../../../shared/nmi.js');
  const L = { A: x => 1 + 0.5 * x, B: x => 2 + 0.25 * x, C: x => -1 - 0.5 * x }; // effect versus P at modifier x
  const S = [['1', 'P', 'A', [0, 2], [0.4, 0.4]], ['2', 'A', 'P', [5, 1], [0.3, 0.5]], ['3', 'P', 'B', [0, 5], [0.4, 0.2]], ['4', 'C', 'P', [1, 2], [0.4, 0.4]]]
    .map(([study, t1, t2, xs, se]) => ({ study, t1, t2, X: xs.map(x => [x]), se, TE: xs.map(x => (t1 === 'P' ? L[t2](x) : -L[t1](x))) }));
  // SE at x of the line through (a, sa) and (b, sb): sqrt((b - x)^2 sa^2 + (x - a)^2 sb^2) / |b - a|
  const se = (s, x) => { const [a, b] = s.X.map(v => v[0]), [sa, sb] = s.se; return Math.hypot((b - x) * sa, (x - a) * sb) / Math.abs(b - a); };
  for (const x of [0, 1.5, 4]) for (const ref of ['P', 'A', 'B', 'C']) for (const list of [S, [...S].reverse()]) {
    const r = N.fit(list, [x], { ref, points: 'subgroups' }), at = t => (t === 'P' ? 0 : L[t](x));
    const v = { A: 1 / (1 / se(S[0], x) ** 2 + 1 / se(S[1], x) ** 2), B: se(S[2], x) ** 2, C: se(S[3], x) ** 2, P: 0 };
    for (const c of r.contrasts) {
      near(c.est, at(c.to) - at(c.from), 1e-9, `${c.from} to ${c.to} at ${x}`);
      const s = Math.sqrt(v[c.from] + v[c.to]);
      near(c.lo, c.est - Z * s, 1e-8, 'lower'); near(c.hi, c.est + Z * s, 1e-8, 'upper');
    }
  }
});
