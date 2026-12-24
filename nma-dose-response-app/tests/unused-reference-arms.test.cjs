'use strict';
// A treatment with too few different doses (typically Placebo, one dose 0) gets no curve and its arms take no part in the fit.
// On gout/Allo (MBNMAdose data, agent + Placebo arms only) that drops the Placebo-controlled study: the page slope is the one of
// the single study without Placebo (45.9), dosresmeta (all arms, reference at dose 0) gives -0.059 (pc2 run 24 Dec 2026,
// audit/rref-pc2/nma-dose-response-app). The page now says how many arms and studies are unused, not only "too few different doses".
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { loadPage } = require('./p61_page.cjs');
const PAGE = path.resolve(__dirname, '..');
test('the warning for a treatment without a curve names the unused arms and studies', async () => {
  const L = fs.readFileSync(path.join(__dirname, 'fixtures', 'gout-mbnmadose.csv'), 'utf8').trim().split(/\r?\n/);
  const h = L.shift(), rows = L.map(l => l.split(','));
  const allo = new Set(rows.filter(r => r[1] === 'Allo').map(r => r[0]));
  const sub = rows.filter(r => allo.has(r[0]) && (r[1] === 'Allo' || r[1] === 'Placebo'));
  const cnt = {}; sub.forEach(r => { cnt[r[0]] = (cnt[r[0]] || 0) + 1; });
  const csv = [h, ...sub.filter(r => cnt[r[0]] >= 2).map(r => r.join(','))].join('\n');
  const p = await loadPage(PAGE), d = p.document;
  d.getElementById('csvInput').value = csv; d.getElementById('modelSelect').value = 'log_linear';
  d.getElementById('baselineToggle').checked = false; d.getElementById('randomEffectsToggle').checked = false;
  d.getElementById('multiArmToggle').checked = false; d.getElementById('referenceSelect').value = 'Placebo';
  d.getElementById('parseCsv').click();
  const w = p.ctx.__p61.state.validation.warnings.find(x => /No curve for Placebo/.test(x));
  assert.ok(w, 'warning present');
  const placeboArms = sub.filter(r => cnt[r[0]] >= 2 && r[1] === 'Placebo').length;
  assert.ok(new RegExp(`Its ${placeboArms} arm`).test(w) && /take no part in the fit/.test(w), w);
});
