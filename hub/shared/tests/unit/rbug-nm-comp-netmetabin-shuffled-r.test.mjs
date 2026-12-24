// R-bug bench, lane nm-comp: the R script the rare-events panel writes (netmetabin-panel.js rScript) reproduces the
// panel's own numbers when the arm lines are shuffled and the treatments renamed so that their sort order reverses.
// Fixture: rbug-nm-comp-netmetabin-shuffled-r.json, from rbug-nm-comp-netmetabin-shuffled-r.R (netmeta 3.4-0 in webR).
// The fault class pinned: a generated script whose data or reference no longer match what the page analysed once
// the input is not in the page's own order (register rows 13, 35, 36, 37, 39, 57, 59, 60).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const NB = require('../../../../nma/netmetabin-panel.js');
const FX = JSON.parse(readFileSync(new URL('./rbug-nm-comp-netmetabin-shuffled-r.json', import.meta.url), 'utf8'));
const RSRC = readFileSync(new URL('./rbug-nm-comp-netmetabin-shuffled-r.R', import.meta.url), 'utf8');

test('fixture: four cases from netmeta, and the stored R source is what rScript() writes today', () => {
  assert.equal(FX.cases.length, 4);
  assert.match(FX.netmeta, /^3\./);
  for (const c of FX.cases) {
    const arms = c.arms.map(([study, treat, event, n]) => ({ study, treat, event, n }));
    assert.ok(RSRC.includes(NB.rScript(arms, { method: 'MH', ccPooled: c.ccPooled })), `${c.id}: script unchanged`);
  }
});

test('page and generated R script agree on shuffled, renamed input (Mantel-Haenszel, with and without pooled correction)', () => {
  let worst = 0;
  for (const c of FX.cases) {
    const arms = c.arms.map(([study, treat, event, n]) => ({ study, treat, event, n }));
    const f = NB.fit(arms, { method: 'MH', ccPooled: c.ccPooled });
    assert.equal(f.ok, true, c.id);
    assert.deepEqual(f.trts.slice().sort(), c.r.trts.slice().sort(), `${c.id}: the same treatments are analysed`);
    c.r.trts.forEach((t, i) => c.r.trts.forEach((u, j) => {
      const a = f.trts.indexOf(t), b = f.trts.indexOf(u);
      const d = Math.max(Math.abs(f.TE[a][b] - c.r.TE[i][j]), Math.abs(f.seTE[a][b] - c.r.seTE[i][j]));
      worst = Math.max(worst, d);
      assert.ok(d < 1e-8, `${c.id} ${t} vs ${u}: ${f.TE[a][b]} (${f.seTE[a][b]}) against R ${c.r.TE[i][j]} (${c.r.seTE[i][j]})`);
    }));
    assert.ok(Math.abs(f.Q - c.r.Q) < 1e-8 && f.df === c.r.df, `${c.id} Q ${f.Q} df ${f.df} against R ${c.r.Q} df ${c.r.df}`);
  }
  assert.ok(worst < 1e-8);
});
