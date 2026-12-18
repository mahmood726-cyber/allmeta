// living-rob-pool against R (archived reference: living-rob-pool-r-validation.R -> .json).
// For every snapshot the R script re-pools from scratch: studies published on or before the
// snapshot date, each with its latest RoB rating dated on or before it, Paule-Mandel tau2, then
// metafor::rma(weights = (1 - bias) / (vi + tau2), tau2 fixed), whose sandwich SE is the engine's
// sqrt(sum w^2 (vi + tau2)) / sum w. 13 cases (page default + 12 random networks), 227 snapshots.
//
// Fault found on main b7df9fca (fail-first below): a date that does not parse was used silently.
//  - A study whose published_date is not a date ("2024-13-01", "01/02/2023") was left out of every
//    snapshot without a word (NaN <= t is false), so the series looked complete with k - 1 studies.
//  - A RoB rating whose date is not a date was treated as dated before every snapshot (NaN > t is
//    false), so a "high" rating typed with a bad date down-weighted the study from its first day.
//  The engine now refuses such rows with a message naming them, and the page shows it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const M = require('../../../../shared/living-rob-pool.js');
const REF = JSON.parse(readFileSync(new URL('./living-rob-pool-r-validation.json', import.meta.url), 'utf8'));
const toRows = rows => rows.map(([yi, vi, pub, hist]) => ({
  yi, vi, published_date: pub,
  rob_history: hist.split(';').map(h => { const [date, rob] = h.split('|'); return { date, rob }; }),
}));

test('living-rob-pool: every snapshot matches metafor (13 cases, 227 snapshots)', () => {
  let n = 0;
  for (const c of REF.cases) {
    const got = M.poolOverTime(toRows(c.rows), c.snapshots.map(s => s.date));
    assert.equal(got.length, c.snapshots.length, c.name);
    c.snapshots.forEach((r, i) => {
      const g = got[i];
      assert.equal(g.date, r.date);
      assert.equal(g.k, r.k, `${c.name} ${r.date} k`);
      if (r.mu === null) {
        for (const key of ['mu', 'se', 'tau2']) {
          assert.equal(r[key], null);
          assert.ok(Number.isNaN(g[key]), `${c.name} ${r.date} ${key}: R has < 2 studies`);
        }
        return;
      }
      for (const key of ['mu', 'se', 'tau2']) {
        assert.ok(Math.abs(g[key] - r[key]) <= 1e-9 * Math.max(1, Math.abs(r[key])), `${c.name} ${r.date} ${key}: ${g[key]} vs R ${r[key]}`);
      }
      n++;
    });
  }
  assert.ok(n >= 150, `compared ${n} pooled snapshots`);
});

test('page identifies the R and metafor versions recorded in the shipped archive', () => {
  const html = readFileSync(new URL('../../../../living-rob-pool/index.html', import.meta.url), 'utf8');
  const rVersion = REF.R_version.match(/^R version (\S+)/)[1];
  assert.ok(html.includes(`R ${rVersion}`), `page must identify archived R ${rVersion}`);
  assert.ok(html.includes(`metafor ${REF.metafor_version}`), 'page must identify archived metafor version');
});

test('living-rob-pool: the page itself reproduces R on its default example', () => {
  const p = loadPage('living-rob-pool/index.html', { shared: ['shared/ma-core.js', 'shared/living-rob-pool.js'] });
  p.el('src').value = readFileSync(new URL('../../../../living-rob-pool/index.html', import.meta.url), 'utf8').match(/<textarea[^>]*id="src"[^>]*>([\s\S]*?)<\/textarea>/)[1];
  p.fire('btn-run');
  const rendered = [...p.el('qs:#series tbody').innerHTML.matchAll(/<tr>(.*?)<\/tr>/g)]
    .map(row => [...row[1].matchAll(/<td>(.*?)<\/td>/g)].map(cell => text(cell[1])));
  const ref = REF.cases.find(c => c.name === 'page-default');
  assert.equal(rendered.length, ref.snapshots.length, 'archive must cover every default page snapshot');
  ref.snapshots.forEach((s, i) => {
    assert.equal(rendered[i][0], s.date);
    assert.equal(rendered[i][1], String(s.k));
    for (const [column, key] of [[2, 'mu'], [3, 'se'], [6, 'tau2']]) {
      assert.equal(rendered[i][column], s[key] === null ? '\u2014' : s[key].toFixed(4), `${s.date} ${key}`);
    }
  });
});

test('living-rob-pool: a published date that is not a date is refused, not silently dropped', () => {
  const rows = toRows([[-0.3, 0.01, '2021-01-15', '2021-01-15|low'], [-0.2, 0.02, '2024-13-01', '2022-01-01|low'], [-0.5, 0.02, '2022-01-01', '2022-01-01|low']]);
  assert.throws(() => M.poolOverTime(rows, ['2025-01-01']), /study 2.*published date "2024-13-01"/i);
});

test('living-rob-pool: a RoB rating whose date is not a date is refused, not applied from day one', () => {
  const rows = toRows([[-0.3, 0.01, '2021-01-15', '2021-01-15|low;2024-02-30x|high'], [-0.2, 0.02, '2021-02-01', '2021-02-01|low'], [-0.5, 0.02, '2022-01-01', '2022-01-01|low']]);
  assert.throws(() => M.poolOverTime(rows, ['2022-06-01']), /study 1.*rating date "2024-02-30x"/i);
});

test('living-rob-pool: the page names the bad row instead of pooling without it', () => {
  const p = loadPage('living-rob-pool/index.html', { shared: ['shared/ma-core.js', 'shared/living-rob-pool.js'] });
  p.el('src').value = 'yi,vi,published_date,rob_history\n-0.30,0.010,2021-01-15,2021-01-15|low\n-0.25,0.014,2021-13-01,2021-06-01|low\n-0.40,0.018,2022-02-20,2022-02-20|low';
  p.fire('btn-run');
  assert.match(text(p.el('qs:#series tbody').innerHTML), /published date "2021-13-01"/);
});
