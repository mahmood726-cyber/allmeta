// citation-dedup: an erratum with a DOI was kept in place of the paper it corrects, and a wrong cluster could not be undone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage } from './helpers/page-vm.mjs';

const TITLE = 'Empagliflozin in patients with heart failure and preserved ejection fraction';
function harness() {
  const made = [], csv = [];
  const el = tag => ({ tag, children: [], style: {}, className: '', textContent: '', attrs: {}, on: {},
    appendChild(c) { this.children.push(c); return c; }, setAttribute(k, v) { this.attrs[k] = v; },
    addEventListener(t, f) { this.on[t] = f; }, click() { this.on.click && this.on.click(); }, remove() {} });
  const p = loadPage('citation-dedup/index.html', { shared: [], globals: { Blob: function (parts) { csv.push(parts.join('')); } } });
  p.ctx.document.createElement = t => { const e = el(t); made.push(e); return e; };
  p.ctx.URL = { createObjectURL: () => 'blob:x', revokeObjectURL() {} };
  p.ctx.document.body.appendChild = () => {};
  return { p, run(text) {
      made.length = 0; p.el('input').value = text; p.el('format').value = 'csv'; p.el('threshold').value = '0.85';
      p.el('year-tol').value = '1'; p.el('req-author').value = 'yes'; p.el('engine').value = 'rules'; p.fire('btn-run');
    },
    press(label, id) { const b = made.filter(e => e.tag === 'button' && e.textContent === label && e.attrs['aria-label'].includes(id)).pop(); assert.ok(b, `button ${label} for ${id}`); b.click(); },
    ids() { csv.length = 0; p.fire('btn-export-clean'); return csv[0].split('\n').slice(1).map(l => l.split(',')[0]); },
    made };
}
const DUP = `id,title,authors,year,journal,doi\nP1,${TITLE},Anker S,2021,NEJM,\nE1,Erratum: ${TITLE},Anker S,2021,NEJM,10.1/err\nX1,A quite different trial of statins,Doe J,2019,Lancet,10.1/x`;

test('the paper is kept, not its erratum, although only the erratum has a DOI', () => {
  const h = harness(); h.run(DUP);
  assert.deepEqual(h.ids(), ['P1', 'X1']);
  assert.ok(h.made.some(e => /notice-flag/.test(e.className)), 'the cluster is flagged');
});
test('"Not a duplicate" takes a record out of the cluster, in the counts and in the CSV', () => {
  const h = harness(); h.run(DUP); h.press('Not a duplicate', 'E1');
  assert.deepEqual(h.ids().sort(), ['E1', 'P1', 'X1']);
  assert.equal(h.p.el('m-dup').textContent, '0');
});
test('"Keep this one" changes which record is exported', () => {
  const h = harness(); h.run(DUP); h.press('Keep this one', 'E1');
  assert.deepEqual(h.ids(), ['E1', 'X1']);
});
test('a paper about corrections is not taken for a notice; the clusters themselves are unchanged', () => {
  const h = harness();
  h.run(`id,title,authors,year,journal,doi\nA,Correction of hyponatraemia in heart failure,Li B,2020,J,10.1/a\nB,Correction of hyponatraemia in heart failure,Li B,2020,J,`);
  assert.deepEqual(h.ids(), ['A']);
  assert.ok(!h.made.some(e => /notice-flag/.test(e.className)));
});
test('the usual forms of a notice title are recognised, whichever publisher wrote it', () => {
  for (const pre of ['Retraction Note: ', 'Retraction Note to: ', 'Published Erratum: ', 'Notice of Retraction: ', 'Author Correction: ']) {
    const h = harness(); h.p.el('input').value = DUP.replace('Erratum: ', pre);
    h.p.el('format').value = 'csv'; h.p.el('threshold').value = '0.7'; h.p.el('year-tol').value = '1'; h.p.el('req-author').value = 'yes'; h.p.el('engine').value = 'rules'; h.p.fire('btn-run');
    assert.deepEqual(h.ids(), ['P1', 'X1'], pre);
  }
});
