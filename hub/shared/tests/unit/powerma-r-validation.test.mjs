// powerma: required information sizes against R (fixture written by powerma-r-validation.R):
//   RTSA 0.2.2 ris()  - fixed-effect size NF and the I2 / D2 adjusted sizes (binary pooled formula; continuous)
//   pwr 1.3-0         - arcsine (Cohen h) size, equal and unequal arms; continuous known-variance size
// 1,175 input sets. Sizes shown on the page are integers, so the RTSA comparisons are exact.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPage } from './helpers/page-vm.mjs';

const FIX = JSON.parse(readFileSync(new URL('./powerma-r-validation.json', import.meta.url), 'utf8'));
const page = () => loadPage('powerma/index.html', { pick: s => s.includes('__almPowerMA') });
const P = page();
const bin = FIX.cases.filter(c => c.outcome === 'binary'), cont = FIX.cases.filter(c => c.outcome === 'continuous');
const inp = (c, extra) => ({ alpha: c.alpha, power: c.power, ratio: c.ratio, p0: c.p0, rrr: c.rrr, md: c.md, sdC: c.sd, ...extra });

test('fixture is RTSA 0.2.2 + pwr 1.3-0 and covers the grid', () => {
  assert.equal(FIX.RTSA, '0.2.2'); assert.equal(FIX.pwr, '1.3-0');
  assert.equal(bin.length, 1000); assert.equal(cont.length, 175);
});

test('binary, arcsine: n per control arm is the Cohen-h closed form (pwr ES.h) for every allocation ratio', () => {
  let worst = 0;
  for (const c of bin) {
    const got = P.ctx.__almPowerMA('binary', inp(c));
    const d = Math.abs(got.nPerArmRaw - c.closed_n) / c.closed_n; worst = Math.max(worst, d);
    assert.ok(d < 1e-12, `${JSON.stringify(c)}: page ${got.nPerArmRaw}`);
  }
  assert.ok(worst < 1e-12);
});

// The page (like RTSA ris() and the TSA program) uses the closed form n = (z_a + z_b)^2 / h^2 (1 + 1/ratio), which
// ignores the far rejection tail Phi(-h sqrt(n/2) - z_a) of a two-sided test. pwr solves the exact two-sided power
// equation, so the page's n is never smaller than pwr's and gives at least the requested power. The gap is
// negligible in the usual range and grows only for low power with a large alpha.
test('binary, arcsine: at the page size pwr.2p2n.test returns at least the requested power (any allocation ratio)', () => {
  let worst = 0, worstUsual = 0;
  for (const c of bin) {
    const excess = c.pwr_power_at_closed_n - c.power;
    assert.ok(excess >= -1e-12, JSON.stringify(c));
    worst = Math.max(worst, excess);
    if (c.alpha <= 0.05 && c.power >= 0.8) worstUsual = Math.max(worstUsual, excess);
  }
  assert.ok(worstUsual < 1e-6, String(worstUsual));   // 9.6e-7 at alpha 0.05, power 0.8
  assert.ok(worst < 5.2e-3, String(worst));           // 5.19e-3 at alpha 0.2, power 0.5
});

test('binary, arcsine, equal arms: n against pwr.2p.test (exact two-sided)', () => {
  let worstUsual = 0, worst = 0, differUsual = 0, differ = 0, n = 0;
  for (const c of bin.filter(c => c.ratio === 1)) {
    const got = P.ctx.__almPowerMA('binary', inp(c));
    const d = (got.nPerArmRaw - c.pwr_n) / c.pwr_n; n++;
    assert.ok(d > -2e-7, 'page n is not below the exact size (pwr uniroot noise 1e-7): ' + JSON.stringify(c));
    worst = Math.max(worst, d);
    const usual = c.alpha <= 0.05 && c.power >= 0.8;
    if (usual) worstUsual = Math.max(worstUsual, Math.abs(d));
    if (got.nPerArm !== Math.ceil(c.pwr_n)) { differ++; if (usual) differUsual++; }
  }
  assert.equal(n, 200);
  assert.ok(worstUsual < 3e-6, String(worstUsual));   // alpha <= 0.05, power >= 0.8: relative 2.5e-6
  assert.equal(differUsual, 0);                       // ... and the rounded-up n per arm is identical
  assert.ok(worst < 0.0215, String(worst));           // alpha 0.2, power 0.5: page n 2.1% above pwr
  assert.equal(differ, 26);                           // rounded n differs in 26/200, all with alpha >= 0.1 or power 0.5
});

test('binary, pooled variance, equal arms: total N equals RTSA ris() NF exactly', () => {
  let n = 0;
  for (const c of bin.filter(c => c.ratio === 1)) {
    const got = P.ctx.__almPowerMA('binary', inp(c, { binaryMethod: 'pooled' })); n++;
    assert.equal(got.totalN, c.rtsa_NF, JSON.stringify(c));
  }
  assert.equal(n, 200);
});

test('continuous, equal arms: total N equals RTSA ris() NF exactly; n per arm matches pwr.norm.test', () => {
  for (const c of cont) {
    const got = P.ctx.__almPowerMA('continuous', inp(c));
    assert.equal(got.totalN, c.rtsa_NF, JSON.stringify(c));
    const d = (got.nPerArmRaw - c.pwr_n) / c.pwr_n;   // same closed form vs exact two-sided relation as above
    assert.ok(d > -1e-5 && d < (c.alpha <= 0.05 && c.power >= 0.8 ? 1e-5 : 0.0215), `${JSON.stringify(c)}: page ${got.nPerArmRaw}`);
  }
});

test('page table: I2- and D2-adjusted total N equal RTSA ris() NR_I2 / NR_D2 exactly', () => {
  // Diversity is never below I2 (Wetterslev 2009), so the page refuses those grid points; RTSA ris() computes them unchecked.
  let n = 0, refused = 0;
  for (const c of FIX.cases.filter(c => c.ratio === 1)) {
    const p = page();
    const set = { outcome: c.outcome, alpha: c.alpha, power: c.power, ratio: 1, i2: c.i2 * 100, d2: c.d2 * 100,
      p0: c.p0 ?? 0.2, rrr: c.rrr ?? 0.25, md: c.md ?? 0.5, 'sd-c': c.sd ?? 1, 'binary-method': 'pooled' };
    for (const [k, v] of Object.entries(set)) p.el(k).value = String(v);
    p.fire('btn-run');
    if (c.d2 < c.i2) {
      assert.match(p.el('tbl-body').innerHTML, /Not computed: D² must be at least I²/); refused++; continue;
    }
    const rows = [...p.el('tbl-body').innerHTML.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)]
      .map(m => [...m[1].matchAll(/<td>([^<]*)<\/td>/g)].map(x => x[1]));
    assert.equal(rows.length, 3, p.el('tbl-body').innerHTML);
    assert.equal(Number(rows[0][1]), c.rtsa_NF, 'single-study total ' + JSON.stringify(c));
    assert.equal(Number(rows[1][1]), c.rtsa_NR_I2, 'I2 row ' + JSON.stringify(c));
    assert.equal(Number(rows[2][1]), c.rtsa_NR_D2, 'D2 row ' + JSON.stringify(c));
    n++;
  }
  assert.equal(n + refused, 375); assert.ok(n > refused, `${n} compared, ${refused} refused`);
});
