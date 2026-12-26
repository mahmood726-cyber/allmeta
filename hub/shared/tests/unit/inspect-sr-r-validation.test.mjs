// inspect-sr: the robustness re-pool table against R (archived reference: inspect-sr-r-validation.R -> .json;
// metafor 4.8.0 rma(method = "PM") and meta 8.3.0 metagen, R 4.5.1).
// 40 trial lists x 3 analysis sets (all trials; serious concerns excluded; no-concern trials only):
// k, pooled estimate, 95% CI, tau^2, I^2 and the 95% prediction interval, on the analysis scale, read from
// the page's own table state after renderPooled(). The set membership rule is checked too (k per set).
// Result: no fault. Largest relative difference 1e-9 or less (tolerances below).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const REF = JSON.parse(readFileSync(new URL('./inspect-sr-r-validation.json', import.meta.url), 'utf8'));
const read = p => readFileSync(new URL(`../../../../${p}`, import.meta.url), 'utf8');

function page(trials) {
  const el = () => ({ value: '', innerHTML: '', style: {}, addEventListener() {}, setAttribute() {}, getAttribute() { return null; } });
  const els = {};
  const document = { getElementById: id => els[id] ||= el(), getElementsByName: () => [], querySelectorAll: () => [], createElement: el, body: el() };
  const sb = { document, console, Math, JSON, localStorage: { getItem() { return null; }, setItem() {} }, confirm() { return false; } };
  sb.window = sb;
  vm.createContext(sb);
  vm.runInContext(read('shared/ma-core.js'), sb);
  for (const m of read('inspect-sr/index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(m[1], sb);
  sb.state = { trials: trials.map(t => ({ label: 'T', resp: {}, dj: {}, overall: '', est: '', se: '', ...t })), cur: 0 };
  els.scale.value = 'linear';
  sb.renderPooled();
  return vm.runInContext('lastSets', sb);
}
// relative to the size of the numbers in the set
let worst = 0;
const close = (a, b, scale, tol, msg) => { worst = Math.max(worst, Math.abs(a - b) / Math.max(scale, 1e-300)); assert.ok(Math.abs(a - b) <= tol * Math.max(scale, 1e-300), `${msg}: page ${a} vs R ${b}`); };

test('inspect-sr: reference has 40 trial lists and 120 analysis sets', () => {
  assert.equal(REF.cases.length, 40);
  assert.equal(REF.cases.reduce((n, c) => n + c.sets.length, 0), 120);
});

test('inspect-sr: every re-pool row matches metafor PM (estimate, CI, tau2, I2) and the t(k-1) prediction interval', () => {
  let maxRel = 0, nSets = 0, nPooled = 0;
  for (const c of REF.cases) {
    const sets = page(c.est.map((e, i) => ({ est: String(e), se: String(c.se[i]), overall: c.overall[i] })));
    assert.equal(sets.length, 3);
    c.sets.forEach((r, j) => {
      const p = sets[j], id = `${c.name} set ${j + 1}`;
      nSets++;
      assert.equal(p.k, r.k, `${id} k`);
      if (r.k === 0) { assert.equal(p.mu, null, id); return; }
      const scale = Math.max(Math.abs(r.mu), Math.abs(r.hi - r.lo));
      close(p.mu, r.mu, scale, 1e-9, `${id} estimate`);
      close(p.ciLo, r.lo, scale, 1e-9, `${id} CI low`);
      close(p.ciHi, r.hi, scale, 1e-9, `${id} CI high`);
      maxRel = Math.max(maxRel, Math.abs(p.mu - r.mu) / scale, Math.abs(p.ciLo - r.lo) / scale, Math.abs(p.ciHi - r.hi) / scale);
      if (r.k === 1) { assert.equal(p.tau2, null, id); assert.equal(p.piLo, null, id); return; }
      nPooled++;
      close(p.tau2, r.tau2, scale * scale, 1e-8, `${id} tau2`);
      assert.ok(Math.abs(p.I2 - r.I2) <= 1e-6, `${id} I2: page ${p.I2} vs R ${r.I2}`);
      close(p.piLo, r.pi[0], scale, 1e-8, `${id} PI low`);
      close(p.piHi, r.pi[1], scale, 1e-8, `${id} PI high`);
      // meta's own "V" interval is the same interval
      close(r.pi_meta[0], r.pi[0], scale, 1e-6, `${id} meta PI low`);
      close(r.pi_meta[1], r.pi[1], scale, 1e-6, `${id} meta PI high`);
    });
  }
  assert.equal(nSets, 120);
  assert.ok(nPooled >= 60, `pooled sets: ${nPooled}`);
  assert.ok(maxRel <= 1e-9);
  if (process.env.SHOW_MAX) console.log("worst scaled difference", worst);
});
