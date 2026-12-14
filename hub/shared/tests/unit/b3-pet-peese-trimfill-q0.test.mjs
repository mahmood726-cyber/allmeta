// pet-peese: trim-and-fill Q0 estimator (Duval & Tweedie 2000), and L0 / R0 / Q0 against
// metafor::trimfill(rma(yi, sei = sei, method = "FE"), estimator = ...) over the 169 published datasets of the
// pinned limit-ma R corpus. Fixture: fixtures/pet-peese-trimfill-reference.json (../_petpeese_trimfill_gen.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import crypto from 'node:crypto';
import { loadPage } from './helpers/page-vm.mjs';

const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const fixture = JSON.parse(read('hub/shared/tests/fixtures/pet-peese-trimfill-reference.json'));
const corpusText = read('limit-ma/validate/corpus/corpus.json'), corpus = JSON.parse(corpusText);
const byId = new Map(corpus.map((d) => [d.id, d]));
const rowsOf = (d) => d.te.map((te, i) => ({ te, se: d.se[i] }));
const page = () => loadPage('pet-peese/index.html', { shared: ['shared/upper-tail.js'], pick: (s) => /function trimAndFill/.test(s) });
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: app ${a} vs R ${b}`);

test('fixture provenance: metafor over the pinned corpus, L0, R0 and Q0', () => {
  assert.equal(fixture.provenance.corpus_md5, crypto.createHash('md5').update(corpusText).digest('hex'));
  assert.deepEqual(fixture.provenance.estimators, ['L0', 'R0', 'Q0']);
  assert.equal(fixture.cases.length + fixture.refusals.length, 3 * corpus.length);
});

test('the page offers Q0 beside L0 and R0', () => {
  const html = read('pet-peese/index.html');
  assert.match(html, /<select id="tf-est"[\s\S]*?<option value="L0" selected>[\s\S]*?<option value="R0">[\s\S]*?<option value="Q0">Q₀<\/option>/);
});

for (const est of ['L0', 'R0', 'Q0']) {
  test(`trim-and-fill ${est}: k0, side and filled estimate, SE and CI = metafor for every corpus dataset`, () => {
    const p = page();
    let n = 0;
    for (const c of fixture.cases.filter((x) => x.estimator === est)) {
      const tf = p.ctx.trimAndFill(rowsOf(byId.get(c.id)), est), tag = `${c.id} ${est}`;
      assert.ok(!tf.refused, `${tag}: refused (${tf.reason})`);
      assert.equal(tf.k0, c.k0, `${tag} k0`);
      assert.equal(tf.side, c.side, `${tag} side`);
      near(tf.adjusted.mean, c.beta, 1e-9, tag + ' beta');
      near(tf.adjusted.se, c.se, 1e-9, tag + ' se');
      near(tf.adjusted.ci[0], c.ci_lb, 1e-9, tag + ' ci.lb');
      near(tf.adjusted.ci[1], c.ci_ub, 1e-9, tag + ' ci.ub');
      n++;
    }
    assert.ok(n >= (est === "Q0" ? 0.7 : 0.99) * corpus.length, `compared ${n}`);
  });
}

test('where metafor stops, the page refuses too (no silent numbers)', () => {
  const p = page();
  for (const c of fixture.refusals) {
    const tf = p.ctx.trimAndFill(rowsOf(byId.get(c.id)), c.estimator);
    assert.ok(tf.refused, `${c.id} ${c.estimator}: R stopped (${c.error}) but the page gave k0 = ${tf.k0}`);
  }
});

test('Q0 is a different estimator: it gives a different k0 from L0 on some corpus datasets', () => {
  const k = (id, e) => fixture.cases.find((x) => x.id === id && x.estimator === e)?.k0;
  assert.ok(corpus.some((d) => k(d.id, 'Q0') !== undefined && k(d.id, 'L0') !== undefined && k(d.id, 'Q0') !== k(d.id, 'L0')));
});

test('page: choosing Q0 shows the Q0 fit, and an undefined Q0 is a refusal row with its reason', async () => {
  const { text } = await import('./helpers/page-vm.mjs');
  const ok = fixture.cases.find((c) => c.estimator === 'Q0' && c.k0 > 0), bad = fixture.refusals[0];
  const show = (d) => { const p = page(); p.el('src').value = d.te.map((t, i) => `${t},${d.se[i]}`).join('\n'); p.el('alpha').value = '0.10'; p.el('tf-est').value = 'Q0'; p.fire('btn-run'); return text(p.el('res-body').innerHTML); };
  const good = show(byId.get(ok.id));
  assert.match(good, new RegExp(`Trim-and-fill \\(k₀=${ok.k0}, sensitivity only\\)\\s+${ok.beta.toFixed(3).replace('-', '\\-')}`), good);
  const refused = show(byId.get(bad.id));
  assert.match(refused, /Trim-and-fill\s+not computed: the Q₀ estimator is undefined/, refused);
});

test('Q0 does not depend on rounding or on the unit: trimmed effects all equal leave zero residuals (Codex #856)', () => {
  const p = page(), rows = [[18, 9], [-18, 6], [-7, 9], [18, 3], [-12, 9]];
  for (const s of [1, 0.1, 10, 1 / 3]) {
    const tf = p.ctx.trimAndFill(rows.map(([te, se]) => ({ te: te * s, se: se * s })), 'Q0');
    assert.ok(!tf.refused, `scale ${s}: ${tf.reason}`);
    assert.equal(tf.k0, 3); assert.equal(tf.side, 'right');
    near(tf.adjusted.mean / s, 18, 1e-9, 'mean'); near(tf.adjusted.se / s, 2.0924574974, 1e-9, 'se');
  }
});

// R 4.6.0, metafor 5.2-1: trimfill(rma(yi, sei = sei, method = "FE"), estimator = "R0") stops on all-equal effects
// ("argument must be coercible to non-negative integer"): no effect lies below the pooled one, so R0 has no largest
// negative rank. The page reported k0 = k - 1 and an SE shrunk by that many invented studies.
test('R0 with no effect below the pooled one is refused, as metafor stops', () => {
  const p = page();
  for (const rows of [[[1, 0.15], [1, 0.38], [1, 0.11]], [[4.18, 0.2], [4.18, 0.3], [4.18, 0.5], [4.18, 0.21], [4.18, 0.8]]]) {
    const tf = p.ctx.trimAndFill(rows.map(([te, se]) => ({ te, se })), 'R0');
    assert.ok(tf.refused, `k0 = ${tf.k0}`);
    assert.match(tf.reason, /R₀ estimator is undefined/);
  }
});

test('page: changing the estimator recomputes, so the row never shows another estimator than the one selected', async () => {
  const { text } = await import('./helpers/page-vm.mjs');
  const p = page(), te = [.9, .8, .6, .5, .4, .3, .25, .22, .2, .21], se = [.4, .35, .3, .22, .2, .15, .1, .08, .05, .06];
  p.el('src').value = te.map((t, i) => `${t},${se[i]}`).join('\n'); p.el('alpha').value = '0.10'; p.el('tf-est').value = 'L0'; p.fire('btn-run');
  assert.match(text(p.el('res-body').innerHTML), /k₀=5/);               // metafor 5.2-1: L0 gives 5, R0 gives 6
  p.el('tf-est').value = 'R0'; p.fire('tf-est', 'change');
  assert.match(text(p.el('res-body').innerHTML), /k₀=6/);
});

// Codex review of #856 (head 047f4a9f): two residuals of equal size and opposite sign. After the first trim the
// pooled effect is exactly -0.45, the residuals are -0.15, +0.15, +0.95, and with the first-occurrence tie rule the
// ranks are 1, 2, 3: Sr = 5 and 2k^2 - 4 Sr + 1/4 = -1.75, so Q0 is undefined. In floating point the two tied
// residuals differ in the last bit, and which is "smaller" changed with the unit: the page gave k0 = 1 for these
// numbers and a refusal for the same numbers times 10.
test('Q0 does not depend on the unit when two residuals tie in size (Codex #856)', () => {
  const p = page(), rows = [[-0.6, 0.2], [-0.3, 0.2], [0.5, 0.5]];
  for (const s of [1, 10, 0.1, 100, 1 / 3, 7]) {
    const tf = p.ctx.trimAndFill(rows.map(([te, se]) => ({ te: te * s, se: se * s })), 'Q0');
    assert.ok(tf.refused, `scale ${s}: k0 = ${tf.k0}`);
    assert.match(tf.reason, /Q₀ estimator is undefined/);
  }
});

// The tie rule is for Q0 only. On the same input L0 and R0 stay as on main, which is what metafor 5.2-1 (R 4.6.0)
// gives for these numbers: trimfill(rma(yi, sei = sei, method = "FE"), estimator = "L0") has k0 = 1 and estimate -0.45,
// and "R0" has k0 = 0 and estimate -0.3796.
test('L0 and R0 are unchanged on the tied-residual input (as main and metafor)', () => {
  const p = page(), rows = [[-0.6, 0.2], [-0.3, 0.2], [0.5, 0.5]].map(([te, se]) => ({ te, se }));
  const l0 = p.ctx.trimAndFill(rows, 'L0'), r0 = p.ctx.trimAndFill(rows, 'R0');
  assert.equal(l0.k0, 1); near(l0.adjusted.mean, -0.45, 1e-9, 'L0 mean');
  assert.equal(r0.k0, 0); near(r0.adjusted.mean, -0.3796, 1e-4, 'R0 mean');
});
