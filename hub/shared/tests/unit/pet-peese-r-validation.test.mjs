// pet-peese vs R, re-run on current main for every row of the results table, over the 169
// published data sets of the pinned corpus (limit-ma/validate/corpus/corpus.json):
//   pet-peese-r-validation.R -> .json  (R 4.5.1, metafor 4.8-0, base lm/confint)
//   FE row = rma(method="FE"); PET = lm(yi ~ sei, w = 1/vi); PEESE = lm(yi ~ vi, w = 1/vi)
//   with confint (t, k-2); the PET/PEESE rule at alpha 0.10 and 0.05; trim-and-fill L0/R0/Q0
//   = metafor::trimfill on the FE fit (k0, side, filled estimate, SE, CI, p).
// 4,875 numbers; no difference above 1e-9 of the standard error (p-values: relative 1e-8).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPage } from './helpers/page-vm.mjs';

const root = new URL('../../../../', import.meta.url);
const R = JSON.parse(readFileSync(new URL('./pet-peese-r-validation.json', import.meta.url), 'utf8'));
const corpus = JSON.parse(readFileSync(new URL('limit-ma/validate/corpus/corpus.json', root), 'utf8'));
const byId = new Map(corpus.map(d => [d.id, d]));
const rowsOf = d => d.te.map((te, i) => ({ te, se: d.se[i] }));
const page = () => loadPage('pet-peese/index.html', { shared: ['shared/upper-tail.js'], pick: s => /function trimAndFill/.test(s) });

test('reference covers every corpus data set', () => {
  assert.match(R._reference, /metafor 4\.8/);
  assert.equal(R.cases.length, corpus.length);
  assert.equal(corpus.length, 169);
  for (const c of R.cases) assert.equal(byId.get(c.id).te.length, c.k);
});

test('FE, PET and PEESE rows (estimate, SE, CI, p) = rma / lm / confint for all 169 data sets', () => {
  const p = page(); let n = 0;
  for (const c of R.cases) {
    const rows = rowsOf(byId.get(c.id)), k = rows.length;
    const fe = p.ctx.fePool(rows);
    [fe.mean, fe.se, fe.ci[0], fe.ci[1]].forEach((x, i) => { n++; assert.ok(Math.abs(x - c.fe[i]) <= 1e-9 * c.fe[1], `${c.id} FE[${i}] ${x} vs ${c.fe[i]}`); });
    n++; assert.ok(Math.abs(fe.p - c.fe[4]) <= 1e-8 * c.fe[4] + 1e-300, `${c.id} FE p ${fe.p} vs ${c.fe[4]}`);
    const { pet, peese } = p.ctx.petPeese(rows), tq = p.ctx.qt975(k - 2);
    for (const [nm, f, r] of [['PET', pet, c.pet], ['PEESE', peese, c.peese]]) {
      assert.equal(f.identified, r[0] !== null, `${c.id} ${nm} identified`);
      if (!f.identified) continue;
      [f.b0, f.seB0, f.b0 - tq * f.seB0, f.b0 + tq * f.seB0].forEach((x, i) => { n++; assert.ok(Math.abs(x - r[i]) <= 1e-9 * r[1], `${c.id} ${nm}[${i}] ${x} vs ${r[i]}`); });
      const pv = p.ctx.pt2(f.b0 / f.seB0, k - 2);
      n++; assert.ok(Math.abs(pv - r[4]) <= 1e-8 * r[4], `${c.id} ${nm} p ${pv} vs ${r[4]}`);
    }
  }
  assert.equal(n, 169 * 15);
});

for (const est of ['L0', 'R0', 'Q0']) {
  test(`trim-and-fill ${est}: k0, side, filled estimate, SE, CI and p = metafor::trimfill for all 169`, () => {
    const p = page(); let fitted = 0;
    for (const c of R.cases) {
      const tf = p.ctx.trimAndFill(rowsOf(byId.get(c.id)), est), r = c[est];
      assert.equal(!!tf.refused, r[0] === null, `${c.id} ${est}: page refuses ${!!tf.refused}, metafor stops ${r[0] === null}`);
      if (tf.refused) continue;
      fitted++;
      assert.equal(tf.k0, r[0], `${c.id} ${est} k0`);
      assert.equal(tf.side === 'left' ? -1 : 1, r[1], `${c.id} ${est} side`);
      [tf.adjusted.mean, tf.adjusted.se, tf.adjusted.ci[0], tf.adjusted.ci[1]].forEach((x, i) =>
        assert.ok(Math.abs(x - r[i + 2]) <= 1e-9 * r[3], `${c.id} ${est}[${i}] ${x} vs ${r[i + 2]}`));
      assert.ok(Math.abs(tf.adjusted.p - r[6]) <= 1e-8 * r[6] + 1e-300, `${c.id} ${est} p`);
    }
    assert.equal(fitted, { L0: 169, R0: 169, Q0: 130 }[est], `${est}: fitted (metafor stops for the rest: Q0 undefined)`);
  });
}

for (const alpha of ['0.10', '0.05']) {
  test(`the page's results table and PET/PEESE choice at alpha ${alpha} = R, as displayed, for all 169`, () => {
    const p = page();
    // three decimals; more when an SE is below 0.005 (then the FE standard error is shown with two figures)
    const decimals = se => se.some(s => s < 0.005) ? Math.max(3, Math.ceil(-Math.log10(1 / Math.sqrt(se.reduce((a, s) => a + 1 / (s * s), 0)))) + 1) : 3;
    const fp = x => (x < 0.001 ? '<0.001' : x.toFixed(3));
    let peeseChosen = 0;
    for (const c of R.cases) {
      const d = byId.get(c.id);
      p.el('src').value = d.te.map((t, i) => `${t}, ${d.se[i]}`).join('\n');
      p.el('alpha').value = alpha; p.el('tf-est').value = 'L0';
      p.fire('btn-run');
      const strip = h => String(h).replace(/<\/?(tr|td|code|div|strong)[^>]*>/g, ' ').replace(/&lt;/g, '<').replace(/\s+/g, ' ').trim();
      const body = strip(p.el('res-body').innerHTML), note = strip(p.el('warn-slot').innerHTML);
      const want = c.pet_p1 < Number(alpha) ? 'PEESE (PET intercept one-sided p <' : 'PET (PET intercept one-sided p ≥';
      // a p within 1e-9 of the threshold could legitimately fall either side; none does
      assert.ok(Math.abs(c.pet_p1 - Number(alpha)) > 1e-9);
      assert.ok(note.includes('Conditional estimator: ' + want), `${c.id} alpha ${alpha}: ${note} (R one-sided p ${c.pet_p1})`);
      if (c.pet_p1 < Number(alpha)) peeseChosen++;
      const dp = decimals(d.se), f3 = x => x.toFixed(dp);
      const line = (name, r) => `${name} ${f3(r[0])} ${f3(r[1])} [${f3(r[2])}, ${f3(r[3])}] ${fp(r[4])}`;
      // toFixed of a value within 1e-9 of a rounding boundary may differ; skip the row then
      const stable = r => r.slice(0, 4).every(x => Math.abs(Math.abs(x * 10 ** dp) % 1 - 0.5) > 1e-6);
      for (const [name, r] of [['FE meta-analysis', c.fe], ['PET intercept', c.pet], ['PEESE intercept', c.peese]]) {
        if (stable(r)) assert.ok(body.includes(line(name, r)), `${c.id} ${name}: want "${line(name, r)}" in "${body}"`);
      }
    }
    assert.ok(peeseChosen > 10 && peeseChosen < 160, `PEESE chosen for ${peeseChosen}`);
  });
}
