// Metamorphic and two-way self-checks on the pairwise pooling core (shared/ma-core.js).
//  - shuffle the studies: same answer; flip every effect: estimate flips, intervals mirror, spread unchanged;
//    shift effects: estimate shifts; rescale effects and variances: estimate, SE scale, tau2 scales by c^2;
//    duplicate every study (fixed effect): same estimate;
//  - two independent fits: REML and ML tau2 against a grid search on the log-likelihood written here;
//    Paule-Mandel tau2 against its defining equation Q(tau2) = k - 1.
// Generated data, fixed seeds: 3,300 pooled fits and 600 two-way checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, dataset, perm, pick, collector } from './_selfcheck.mjs';
const M = load('ma-core.js');
const KEYS = ['mu', 'se', 'tau2', 'Q', 'I2', 'ciLo', 'ciHi', 'piLo', 'piHi'];

test('pool: shuffle, sign flip, shift, scale, duplication (9 estimators x with/without HKSJ)', () => {
  const c = collector();
  for (let seed = 1; seed <= 60; seed++) {
    const k = 2 + (seed % 12), { yi, vi } = dataset(seed, k, [0, 0.05, 0.3, 1][seed % 4]);
    for (const method of ['FE', 'DL', 'PM', 'REML', 'ML', 'HE', 'HS', 'SJ', 'EB']) for (const knha of [false, true]) {
      const o = { method, knha, pi: true }, tag = `${method} knha=${knha} seed=${seed} k=${k}`, b = M.pool(yi, vi, o);
      for (const key of KEYS) c.ok(tag + ' finite ' + key, b[key] == null || Number.isFinite(b[key]), String(b[key]));
      const p = perm(k, seed * 7 + 1);
      c.same(tag + ' shuffle', b, M.pool(pick(yi, p), pick(vi, p), o), KEYS, 1e-7);
      const mirror = { mu: -b.mu, se: b.se, tau2: b.tau2, Q: b.Q, I2: b.I2, ciLo: -b.ciHi, ciHi: -b.ciLo, piLo: b.piHi == null ? null : -b.piHi, piHi: b.piLo == null ? null : -b.piLo };
      c.same(tag + ' sign flip', mirror, M.pool(yi.map((x) => -x), vi, o), Object.keys(mirror), 1e-7);
      c.same(tag + ' shift', { mu: b.mu + 100, se: b.se, tau2: b.tau2, Q: b.Q }, M.pool(yi.map((x) => x + 100), vi, o), ['mu', 'se', 'tau2', 'Q'], 1e-6);
      const s = 7.5;
      c.same(tag + ' scale', { mu: b.mu * s, se: b.se * s, tau2: b.tau2 * s * s, Q: b.Q, I2: b.I2 }, M.pool(yi.map((x) => x * s), vi.map((v) => v * s * s), o), ['mu', 'se', 'tau2', 'Q', 'I2'], 1e-6);
      if (method === 'FE') c.same(tag + ' duplicate', { mu: b.mu }, M.pool([...yi, ...yi], [...vi, ...vi], o), ['mu'], 1e-9);
      c.ok(tag + ' CI contains estimate', b.ciLo <= b.mu && b.mu <= b.ciHi, JSON.stringify(b));
      if (b.piLo != null) c.ok(tag + ' prediction interval contains CI', b.piLo <= b.ciLo + 1e-12 && b.piHi >= b.ciHi - 1e-12, JSON.stringify(b));
      c.ok(tag + ' ranges', b.tau2 >= 0 && b.I2 >= -1e-9 && b.I2 <= 100 + 1e-9, JSON.stringify(b));
    }
  }
  c.done(assert);
});

function ll(yi, vi, t2, reml) { let sw = 0, swy = 0, ld = 0; yi.forEach((y, i) => { const w = 1 / (vi[i] + t2); sw += w; swy += w * y; ld += Math.log(vi[i] + t2); }); const mu = swy / sw; let q = 0; yi.forEach((y, i) => { q += (y - mu) ** 2 / (vi[i] + t2); }); return -0.5 * (ld + q + (reml ? Math.log(sw) : 0)); }

test('two ways: REML and ML tau2 reach the highest value of the log-likelihood on a grid; PM solves Q(tau2) = k-1', () => {
  const c = collector();
  for (let seed = 1; seed <= 200; seed++) {
    const k = 3 + (seed % 15), { yi, vi } = dataset(seed, k, [0, 0.1, 0.5, 2][seed % 4]);
    for (const [m, reml] of [['REML', true], ['ML', false]]) {
      const t = M.pool(yi, vi, { method: m }).tau2, mine = ll(yi, vi, t, reml);
      let best = -Infinity, bt = 0;
      for (let g = 0; g <= 2000; g++) { const t2 = (g / 2000) ** 3 * 20, l = ll(yi, vi, t2, reml); if (l > best) { best = l; bt = t2; } }
      c.ok(`${m} seed=${seed} k=${k}`, best <= mine + 1e-7, `page tau2=${t} ll=${mine}; grid tau2=${bt} ll=${best}`);
    }
    const pm = M.pool(yi, vi, { method: 'PM' }).tau2; let sw = 0, swy = 0; yi.forEach((y, i) => { const w = 1 / (vi[i] + pm); sw += w; swy += w * y; });
    const mu = swy / sw; let Q = 0; yi.forEach((y, i) => { Q += (y - mu) ** 2 / (vi[i] + pm); });
    c.ok(`PM seed=${seed}`, pm > 0 ? Math.abs(Q - (k - 1)) < 1e-6 : Q <= k - 1 + 1e-9, `tau2=${pm} Q=${Q} k-1=${k - 1}`);
  }
  c.done(assert);
});
