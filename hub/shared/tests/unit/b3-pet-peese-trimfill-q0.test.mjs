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
