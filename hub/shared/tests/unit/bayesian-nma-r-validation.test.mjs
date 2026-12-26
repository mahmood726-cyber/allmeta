// bayesian-nma (bayesian-nma/index.html) against R. Fixture: bayesian-nma-r-validation.json, written by
// bayesian-nma-r-validation.R: 96 seeded networks (star, line, loop, fully connected; 3-8 treatments; effects of
// order 1e-4 to 1e9; rows entered in either direction; any reference). Reference on every case: the model written out
// in base R (weighted least squares, generalised DL tau2, P-score); on every 6th case also netmeta (random effects,
// DL) and netrank. Checked: effects and SEs versus the reference, tau2, I2, SUCRA (= P-score, exact under the page's
// multivariate-normal posterior) in both directions, and P(better than reference).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPage, text } from './helpers/page-vm.mjs';

const FX = JSON.parse(readFileSync(new URL('./bayesian-nma-r-validation.json', import.meta.url), 'utf8'));
const page = () => loadPage('bayesian-nma/index.html', { shared: ['shared/upper-tail.js'], pick: s => s.includes('function fitNMA(') });
const src = c => c.t1.map((a, i) => `${a}, ${c.t2[i]}, ${c.te[i]}, ${c.se[i]}`).join('\n');
const stats = { est: 0, se: 0, tau2: 0, I2: 0, sucra: 0, netmeta: 0, netrank: 0 };
const bump = (k, v) => { if (v > stats[k]) stats[k] = v; };

test('bayesian-nma fixture', () => {
  assert.equal(FX.cases.length, 96);
  assert.match(FX.netmeta, /^\d/);
  assert.equal(FX.cases.filter(c => c.netmeta).length, 16);
});

test('bayesian-nma: effects, SE, tau2 and I2 equal the R reference (random effects, DL)', () => {
  const p = page();
  for (const c of FX.cases) {
    const r = p.ctx.__almBNMA(src(c), c.ref, 'negative');
    assert.equal(r.refTrt, c.ref, c.id);
    const sc = c.scale;
    c.trts.forEach((t, i) => {
      if (t === c.ref) return;
      const d1 = Math.abs(r.estimates[t].est - c.est[i]) / Math.max(Math.abs(c.est[i]), sc * 1e-2);
      const d2 = Math.abs(r.estimates[t].se - c.se_est[i]) / c.se_est[i];
      bump('est', d1); bump('se', d2);
      assert.ok(d1 < 1e-8 && d2 < 1e-8, `${c.id} ${t} vs ${c.ref}: ${r.estimates[t].est} (${r.estimates[t].se}) vs R ${c.est[i]} (${c.se_est[i]})`);
    });
    const dt = Math.abs(r.tau2 - c.tau2) / Math.max(c.tau2, sc * sc * 1e-6); bump('tau2', dt);
    assert.ok(dt < 1e-8, `${c.id} tau2 ${r.tau2} vs ${c.tau2}`);
    if (c.I2 !== null) { const di = Math.abs(r.I2 / 100 - c.I2); bump('I2', di); assert.ok(di < 1e-9, `${c.id} I2 ${r.I2} vs ${c.I2}`); }
  }
});

test('bayesian-nma: netmeta and netrank themselves agree with the page where they ran', () => {
  const p = page();
  let n = 0, refused = 0;
  for (const c of FX.cases) {
    if (!c.netmeta) continue;
    if (c.netmeta.error) { refused++; assert.equal(c.scale, 1e9, `${c.id}: netmeta stopped: ${c.netmeta.error}`); continue; }
    n++;
    const N = c.netmeta, sc = c.scale;
    for (const [dir, key] of [['negative', 'pscore_small'], ['positive', 'pscore_large']]) {
      const r = p.ctx.__almBNMA(src(c), c.ref, dir);
      c.trts.forEach((t, i) => {
        const ds = Math.abs(r.sucra[t] - N[key][i]); bump('netrank', ds);
        // 1e-6, not tighter: at effects of order 1e-4 netmeta's own estimates carry a relative error near 4e-7
        // (N37: netmeta 1.89951787e-5, the weighted least squares written out in R and the page both 1.89951718e-5),
        // and its P-scores inherit it. The exact comparison of SUCRA is the next test.
        assert.ok(ds < 1e-6, `${c.id} ${dir} SUCRA ${t}: page ${r.sucra[t]} vs netrank ${N[key][i]}`);
        if (t === c.ref) return;
        const d = Math.max(Math.abs(r.estimates[t].est - N.est[i]) / Math.max(Math.abs(N.est[i]), sc * 1e-2), Math.abs(r.estimates[t].se - N.se_est[i]) / N.se_est[i]);
        bump('netmeta', d);
        assert.ok(d < 1e-6, `${c.id} ${t}: page ${r.estimates[t].est} (${r.estimates[t].se}) vs netmeta ${N.est[i]} (${N.se_est[i]})`);
      });
      const dt = Math.abs(r.tau2 - N.tau2) / Math.max(N.tau2, sc * sc * 1e-6); bump('netmeta', dt);
      assert.ok(dt < 1e-7, `${c.id} tau2 ${r.tau2} vs netmeta ${N.tau2}`);
    }
  }
  assert.ok(n >= 10, `netmeta fits compared: ${n} (stopped on ${refused})`);
});

test('bayesian-nma: SUCRA equals the P-score exactly (both directions)', () => {
  const p = page();
  for (const c of FX.cases) for (const [dir, key] of [['negative', 'pscore_small'], ['positive', 'pscore_large']]) {
    const r = p.ctx.__almBNMA(src(c), c.ref, dir);
    c.trts.forEach((t, i) => {
      const d = Math.abs(r.sucra[t] - c[key][i]); bump('sucra', d);
      assert.ok(d < 1e-9, `${c.id} ${dir} SUCRA ${t}: page ${r.sucra[t]} vs netrank ${c[key][i]}`);
    });
  }
});

test('bayesian-nma: the page shows netrank\'s SUCRA to the printed decimal, and P(better than reference) = pnorm', () => {
  const p = page();
  for (const c of FX.cases.filter(c => c.scale === 1).slice(0, 30)) {
    p.el('src').value = src(c); p.el('ref').value = c.ref; p.el('direction').value = 'negative';
    p.fire('btn-run');
    const su = text(p.el('sucra').innerHTML), eff = text(p.el('eff-body').innerHTML);
    c.trts.forEach((t, i) => {
      assert.ok(su.includes(`${t} ${(c.pscore_small[i] * 100).toFixed(1)}%`), `${c.id}: SUCRA ${t} ${(c.pscore_small[i] * 100).toFixed(1)}% not in "${su}"`);
      if (t === c.ref) return;
      assert.ok(eff.includes(`${t} vs ${c.ref}`) && eff.includes(c.p_lower_than_ref[i].toFixed(3)), `${c.id}: P(better) ${t} ${c.p_lower_than_ref[i].toFixed(3)} not in "${eff}"`);
    });
  }
});

test('bayesian-nma: two runs of the same data give the same ranking (no random draws)', () => {
  const p = page(), c = FX.cases[1];
  assert.deepEqual(p.ctx.__almBNMA(src(c), c.ref, 'negative').sucra, p.ctx.__almBNMA(src(c), c.ref, 'negative').sucra);
  assert.doesNotMatch(p.html, /Math\.random|mulberry32/);
});

test('bayesian-nma: largest differences (printed for the record)', () => {
  console.log('bayesian-nma max differences vs netmeta:', JSON.stringify(stats));
});
