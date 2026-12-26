// R-bug bench, lane nm-comp: multi-outcome NMA engine (shared/multi-outcome-nma.js) on the networks of its R fixture
// (multi-outcome-nma-r-validation.json). Pins that the engine does not show these specific fault classes on the
// tested inputs: results that depend on the order of the rows, on which treatment a contrast names first, or on how
// treatment names sort. Register rows (netmeta_issue_register.csv): 3, 53 (results attached to the wrong treatment
// after reordering) as they would show in this page's own hand-off.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../../../../shared/multi-outcome-nma.js');
const FX = JSON.parse(readFileSync(new URL('./multi-outcome-nma-r-validation.json', import.meta.url), 'utf8'));

function lcg(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const rnd = lcg(5);
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function studiesOf(c, { flip = false, map = (x) => x, shuf = false } = {}) {
  const by = new Map();
  for (const r of (shuf ? shuffle(c.rows) : c.rows)) {
    if (!by.has(r.study)) by.set(r.study, { id: r.study, contrasts: [] });
    const f = flip && rnd() < 0.5;
    by.get(r.study).contrasts.push({ trtA: map(f ? r.tB : r.tA), trtB: map(f ? r.tA : r.tB), outcomes: r.y.map((y, k) => (y === null ? null : { yi: f ? -y : y, sei: r.se[k] })) });
  }
  return [...by.values()];
}

test('multi-outcome NMA: shuffled rows, flipped contrasts and renamed treatments give the same effects and tau', () => {
  const NAMES = ['zz', 'y(1)', 'x+w', '10', '2', 'B b', 'a'];
  let n = 0; const worst = { shuffle: 0, flip: 0, rename: 0 };
  for (const c of FX.cases) {
    const T = c.treatments, f = M.fit(studiesOf(c), T, { K: c.K });
    if (!f.ok) continue;
    n++;
    const vec = (g, map = (x) => x) => g.effects.flatMap((e) => T.slice(1).flatMap((t) => [e[map(t)].estimate / c.scale, e[map(t)].se / c.scale])).concat(g.taus.map((t) => t / c.scale));
    const v0 = vec(f);
    const d = (g, map) => { assert.equal(g.ok, true, c.id); const v = vec(g, map); return Math.max(...v0.map((x, i) => Math.abs(x - v[i]) / Math.max(1e-6, Math.abs(x)))); };
    const map = (t) => (t === T[0] ? t : NAMES[T.indexOf(t)]);
    worst.shuffle = Math.max(worst.shuffle, d(M.fit(studiesOf(c, { shuf: true }), T, { K: c.K })));
    worst.flip = Math.max(worst.flip, d(M.fit(studiesOf(c, { flip: true }), T, { K: c.K })));
    worst.rename = Math.max(worst.rename, d(M.fit(studiesOf(c, { map }), T.map(map), { K: c.K }), map));
  }
  assert.ok(n >= 50, `${n} fixture networks fitted`);
  assert.ok(worst.shuffle < 1e-8 && worst.flip < 1e-8 && worst.rename < 1e-8, JSON.stringify(worst));
});
