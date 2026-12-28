import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPage } from '../../hub/shared/tests/unit/helpers/page-vm.mjs';

const refs = JSON.parse(readFileSync(new URL('./supplied-display.json', import.meta.url)));
const page = loadPage('living-meta/living-meta-complete.html', {
  shared: ['shared/ma-core.js', 'shared/upper-tail.js']
});
const L = page.ctx.LMA;
L.escapeHtml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const near = (a, b, label) => assert.ok(Number.isFinite(a) && Math.abs(a - b) < 1e-7, `${label}: ${a} vs R ${b}`);

test('CSV panel and dated snapshots match R 4.6.0 on simulated data', () => {
  assert.match(refs.R, /4\.6\.0/);
  for (const c of refs.cases) {
    const studies = c.y.map((yi, i) => ({ id: `S${i}`, yi, vi: c.v[i], date: `2020-01-${String(i + 1).padStart(2, '0')}` }));
    const got = L.analyseSuppliedStudies(studies);
    page.el('study-csv').value = 'study,date,yi,vi\n' + studies.map(s => `${s.id},${s.date},${s.yi},${s.vi}`).join('\n');
    L.runSuppliedAnalysis();
    const html = page.el('supplied-results').innerHTML;
    for (const key of Object.keys(c.reml)) near(got.reml[key], c.reml[key], `${c.id} ${key}`);
    for (const key of ['estimate', 'ci_lower', 'ci_upper', 'tau2']) assert.ok(html.includes(c.reml[key].toFixed(4)), `${c.id} displayed ${key}`);
    assert.ok(html.includes(c.reml.I2.toFixed(1) + '%'));
    assert.ok(html.includes(c.reml.Q.toFixed(2)));
    assert.ok(html.includes(c.reml.pvalue_Q.toFixed(3)));
    for (const part of ['egger', 'begg', 'trimfill']) {
      if (c[part][Object.keys(c[part])[0]] === null) {
        assert.equal(got[part].estimable, false, `${c.id} ${part}`);
      } else {
        for (const key of Object.keys(c[part])) {
          near(got[part][key], c[part][key], `${c.id} ${part}.${key}`);
          if (key !== 'k0') assert.ok(html.includes(c[part][key].toFixed(4)), `${c.id} displayed ${part}.${key}`);
        }
      }
    }
    assert.equal(got.snapshots.length, c.snapshots.length);
    got.snapshots.forEach((s, i) => {
      for (const key of ['estimate', 'ci_lower', 'ci_upper', 'tau2', 'I2']) near(s[key], c.snapshots[i][key], `${c.id} snapshot ${i} ${key}`);
      assert.ok(html.includes(c.snapshots[i].estimate.toFixed(4)));
    });
  }
});

test('invalid CSV is escaped and replaces previous results', () => {
  page.el('supplied-results').innerHTML = 'stale result';
  page.el('study-csv').value = 'study,yi,vi\nS,<img>,.04\nB,.2,.05\nC,.3,.06';
  L.runSuppliedAnalysis();
  const html = page.el('supplied-results').innerHTML;
  assert.match(html, /Not run: input refused/);
  assert.match(html, /&lt;img&gt;/);
  assert.doesNotMatch(html, /stale result|<img>/);
});
