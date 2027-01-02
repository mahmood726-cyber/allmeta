// mcid: every number the page shows, against the R reference in mcid-r-validation.R
// (published formulas in base R; z = qnorm(0.975)). 56 input sets + 63 NI-margin pairs.
// The fixture mcid-r-validation.json is that script's output (R 4.5.1 in the repository's WebR).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPage } from './helpers/page-vm.mjs';

const FIX = JSON.parse(readFileSync(new URL('./mcid-r-validation.json', import.meta.url), 'utf8'));
const KEYS = ['halfSD', 'threeSD', 'oneSEM', 'semBand95', 'sdc', 'anchor', 'niMargin'];
const page = () => loadPage('mcid/index.html', { pick: s => s.includes('function run()') });
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-300, Math.abs(b));

test('mcid: the 95% z constant is R qnorm(0.975) within 2 units in the last place', () => {
  // native R prints 1.959963984540054 (the page's constant); the WebR build that wrote the fixture returns
  // 1.9599639845400536, two units in the last place lower. The true value is 1.95996398454005423...
  const z = page().ctx.__almMcid({ sd: 1, sem: 1, somewhat: 0, none: 0, hist: 0, frac: 0 }).z975;
  assert.ok(Math.abs(z - FIX.z975) <= 4.5e-16, `page ${z}, R ${FIX.z975}`);
});

test('mcid: computed thresholds equal R on every input set (relative 1e-15)', () => {
  const p = page(); let worst = 0;
  for (const c of FIX.cases) {
    const got = p.ctx.__almMcid(c);
    for (const k of KEYS) {
      const d = c[k] === 0 ? Math.abs(got[k]) : rel(got[k], c[k]);
      worst = Math.max(worst, d);
      assert.ok(d <= 4e-16, `${k} for ${JSON.stringify(c)}: page ${got[k]}, R ${c[k]}`);
    }
  }
  assert.ok(FIX.cases.length >= 50 && worst <= 4e-16);
});

test('mcid: NI margin (1 - f) x M1 equals R for every preserved fraction and historical effect', () => {
  const p = page();
  for (const [hist, frac, want] of FIX.ni) {
    const got = p.ctx.__almMcid({ sd: 1, sem: 1, somewhat: 0, none: 0, hist, frac }).niMargin;
    assert.ok(want === 0 ? Math.abs(got) < 1e-300 : rel(got, want) <= 4e-16, `M1 ${hist}, f ${frac}: page ${got}, R ${want}`);
  }
});

test('mcid: the table and the export carry the same values (2 and 4 decimals) as R', () => {
  // SEM can never exceed SD (the page refuses it), so the grid's impossible sem > sd pairings are not pooled here.
  const possible = FIX.cases.filter(c => c.sem <= c.sd);
  assert.ok(possible.length > 0 && possible.length < FIX.cases.length);
  for (const c of FIX.cases.filter(c => c.sem > c.sd)) {
    const p = page(); p.el('d-sd').value = String(c.sd); p.el('d-sem').value = String(c.sem); p.fire('btn-run');
    assert.match(p.el('tbody').innerHTML, /SEM cannot exceed/);
  }
  for (const c of possible) {
    const p = page();
    const ids = { 'd-sd': c.sd, 'd-sem': c.sem, 'a-somewhat': c.somewhat, 'a-none': c.none, 'ni-hist': c.hist, 'ni-frac': c.frac };
    for (const [k, v] of Object.entries(ids)) p.el(k).value = String(v);
    p.fire('btn-run');
    const shown = [...p.el('tbody').innerHTML.matchAll(/<\/code><\/td><td>(-?[\d.]+)<\/td>/g)].map(m => Number(m[1]));
    const want = KEYS.map(k => c[k]);
    assert.equal(shown.length, 7, p.el('tbody').innerHTML);
    shown.forEach((v, i) => assert.ok(Math.abs(v - want[i]) <= 0.005 * (1 + 1e-9), `${KEYS[i]}: shown ${v}, R ${want[i]}`));
    const exp = p.ctx.__almLastMcid().thresholds.map(t => t.value);
    exp.forEach((v, i) => assert.ok(Math.abs(v - want[i]) <= 0.00005 * (1 + 1e-9), `${KEYS[i]}: exported ${v}, R ${want[i]}`));
  }
});
