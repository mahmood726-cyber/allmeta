// Metamorphic self-checks on ten other engines: Egger, trim-and-fill, UWLS, Q-profile CI, permutation
// test of a slope, location-scale model, selection model, prediction-interval methods, exact fragility
// index, and the page-level fuzz rule (hostile inputs must give a clean error or a finite answer).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, dataset, perm, pick, collector, rng, gauss } from './_selfcheck.mjs';
globalThis.AlmMaCore = load('ma-core.js');
const E = load('egger.js'), T = load('trimfill.js'), U = load('uwls.js'), H = load('heterogeneity-ci.js'), P = load('permutest.js'), L = load('location-scale.js'), S = load('selmodel.js'), PM = load('pima.js'), F = load('fragility.js');
const nums = (o) => Object.keys(o).filter((k) => typeof o[k] === 'number');

test('shuffle, sign flip and rescale on Egger, trim-and-fill, UWLS, Q-profile, permutation test, location-scale, selection model, PI methods', () => {
  const c = collector();
  for (let seed = 1; seed <= 40; seed++) {
    const k = 4 + (seed % 12), { yi, vi } = dataset(seed, k, [0, 0.2, 0.6][seed % 3]), se = vi.map(Math.sqrt), p = perm(k, seed + 5), x = yi.map((_, i) => ((i * 7 + seed) % 11) / 3), tag = (s) => `${s} seed=${seed} k=${k}`;
    const rows = yi.map((y, i) => ({ y, se: se[i] })), e0 = E.eggerTest(rows);
    if (e0) { c.same(tag('egger shuffle'), e0, E.eggerTest(p.map((i) => rows[i])), nums(e0), 1e-7);
      const e2 = E.eggerTest(rows.map((r) => ({ y: -r.y, se: r.se }))); if (e2) { c.same(tag('egger flip p'), { p: e0.p }, { p: e2.p }, ['p'], 1e-7); c.same(tag('egger flip intercept'), { v: -e0.intercept }, { v: e2.intercept }, ['v'], 1e-7); } }
    for (const method of ['FE', 'DL', 'REML']) { const t0 = T.trimAndFill(yi, vi, { method, side: 'left' });
      c.same(tag('trimfill shuffle ' + method), t0, T.trimAndFill(pick(yi, p), pick(vi, p), { method, side: 'left' }), ['k0', 'mu', 'se', 'tau2'], 1e-7);
      c.same(tag('trimfill flip ' + method), { k0: t0.k0, mu: -t0.mu, se: t0.se }, T.trimAndFill(yi.map((z) => -z), vi, { method, side: 'right' }), ['k0', 'mu', 'se'], 1e-6); }
    const u0 = U.uwls(yi, vi);
    c.same(tag('uwls shuffle'), u0, U.uwls(pick(yi, p), pick(vi, p)), ['mu', 'se', 'phi', 'Q'], 1e-8);
    c.same(tag('uwls flip'), { mu: -u0.mu, se: u0.se, ciLo: -u0.ciHi, ciHi: -u0.ciLo }, U.uwls(yi.map((z) => -z), vi), ['mu', 'se', 'ciLo', 'ciHi'], 1e-8);
    const st = yi.map((y, i) => ({ est: y, v: vi[i] })), h0 = H.qProfileCI(st);
    if (h0) { c.same(tag('qprofile shuffle'), h0, H.qProfileCI(p.map((i) => st[i])), ['tau2Lo', 'tau2Hi', 'I2Lo', 'I2Hi'], 1e-6);
      c.same(tag('qprofile scale'), { tau2Lo: h0.tau2Lo * 9, tau2Hi: h0.tau2Hi * 9, I2Lo: h0.I2Lo, I2Hi: h0.I2Hi }, H.qProfileCI(st.map((s) => ({ est: s.est * 3, v: s.v * 9 }))), ['tau2Lo', 'tau2Hi', 'I2Lo', 'I2Hi'], 1e-5, 1e-8); }
    if (k <= 7) { const a = P.permTestSlope(yi, vi, x, { exactMax: 8 });
      c.same(tag('permutest shuffle'), a, P.permTestSlope(pick(yi, p), pick(vi, p), pick(x, p), { exactMax: 8 }), ['p', 'tObs'], 1e-8);
      c.same(tag('permutest flip'), { p: a.p, tObs: -a.tObs }, P.permTestSlope(yi.map((z) => -z), vi, x, { exactMax: 8 }), ['p', 'tObs'], 1e-8); }
    const X = x.map((v) => [1, v]), Z = x.map(() => [1]), l0 = L.fit(yi, vi, X, Z, {});
    c.same(tag('locscale shuffle'), l0, L.fit(pick(yi, p), pick(vi, p), pick(X, p), pick(Z, p), {}), nums(l0), 1e-5, 1e-7);
    const s0 = S.fit(yi, vi, {}); c.same(tag('selmodel shuffle'), s0, S.fit(pick(yi, p), pick(vi, p), {}), nums(s0), 1e-4, 1e-6);
    for (const method of ['HTS', 'HK', 'KR']) { const a = PM.pima(yi, se, { method }), b = PM.pima(pick(yi, p), pick(se, p), { method }), f = PM.pima(yi.map((z) => -z), se, { method });
      c.same(tag('pima shuffle ' + method), a, b, nums(a), 1e-6, 1e-8);
      c.same(tag('pima flip ' + method), { lpi: -a.upi, upi: -a.lpi, lci: -a.uci, uci: -a.lci }, f, ['lpi', 'upi', 'lci', 'uci'], 1e-6, 1e-8); }
  }
  c.done(assert);
});

test('exact fragility index: same for any study order and when the two arms swap', () => {
  const c = collector();
  for (let seed = 1; seed <= 40; seed++) {
    const r = rng(seed), k = 2 + (seed % 5), st = Array.from({ length: k }, () => { const n1 = 30 + Math.floor(r() * 100), n0 = 30 + Math.floor(r() * 100); return { n1, n0, e1: Math.floor(r() * n1 * 0.4), e0: Math.floor(r() * n0 * 0.5) }; });
    for (const measure of ['OR', 'RR']) { const a = F.fragility(st, { measure }), p = perm(k, seed);
      c.same(`fragility shuffle ${measure} seed=${seed}`, a, F.fragility(pick(st, p), { measure }), ['FI', 'FQ'], 0, 0);
      c.same(`fragility arm swap ${measure} seed=${seed}`, a, F.fragility(st.map((s) => ({ n1: s.n0, n0: s.n1, e1: s.e0, e0: s.e1 })), { measure }), ['FI'], 0, 0); }
  }
  c.done(assert);
});

test('fuzz: hostile inputs (k=1..8, equal values, 1e-14 and 1e12 variances, 1e9 effects) never give a non-finite pooled answer, a reversed CI or a p outside 0-1', () => {
  const c = collector(), r = rng(99);
  const fin = (tag, o, keys) => { if (!o) return; for (const k of keys) if (typeof o[k] === 'number' && !Number.isFinite(o[k])) c.faults.push(`${tag}: ${k} = ${o[k]}`); };
  for (let it = 0; it < 300; it++) {
    const k = [2, 3, 4, 5, 8][Math.floor(r() * 5)], kind = Math.floor(r() * 9), yi = [], vi = [];
    for (let i = 0; i < k; i++) { let y = 0.3 * gauss(r), v = 0.01 + 0.2 * r();
      if (kind === 1) y = 0.5; if (kind === 2) v = 0.04; if (kind === 3) v = 1e-14 * (1 + r()); if (kind === 4) { y *= 1e9; v *= 1e18; } if (kind === 5) v = 1e12 * (1 + r()); if (kind === 7) { y = Math.round(y * 10) / 10; v = 0.05; } if (kind === 8) y *= 50; yi.push(y); vi.push(v); }
    const lab = `kind=${kind} k=${k} yi=${JSON.stringify(yi.map((z) => +z.toPrecision(4)))} vi=${JSON.stringify(vi.map((z) => +z.toPrecision(4)))}`;
    for (const method of ['FE', 'DL', 'PM', 'REML', 'ML', 'HE', 'HS', 'SJ']) for (const knha of [false, true]) {
      let o; try { o = globalThis.AlmMaCore.pool(yi, vi, { method, knha, pi: true }); } catch (e) { continue; }
      fin(`pool ${method} knha=${knha} ${lab}`, o, ['mu', 'se', 'tau2', 'Q', 'I2', 'ciLo', 'ciHi', 'piLo', 'piHi']);
      if (o.ciLo > o.ciHi) c.faults.push(`pool ${method} ${lab}: ciLo > ciHi`);
    }
    for (const [name, f, keys] of [['egger', () => E.eggerTest(yi.map((y, i) => ({ y, se: Math.sqrt(vi[i]) }))), ['intercept', 'se', 't', 'p']], ['uwls', () => U.uwls(yi, vi), ['mu', 'se', 'ciLo', 'ciHi']], ['trimfill', () => T.trimAndFill(yi, vi, { method: 'DL', side: 'left' }), ['mu', 'se']]]) {
      let o; try { o = f(); } catch (e) { continue; } fin(`${name} ${lab}`, o, keys);
      if (o && typeof o.p === 'number' && (o.p < 0 || o.p > 1)) c.faults.push(`${name} ${lab}: p = ${o.p}`);
    }
  }
  c.done(assert);
});
