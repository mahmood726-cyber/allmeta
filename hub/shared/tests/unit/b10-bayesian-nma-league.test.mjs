// B10: the ranking page (bayesian-nma) is described as reporting "SUCRA values, rank probabilities and a league table".
// The quick analysis printed SUCRA, a bar chart and effects against one reference only. This spec pins the league table
// the quick analysis now adds: every ordered pair of treatments, estimate d_row - d_col with a 95% interval, computed
// exactly from the fitted estimates and their covariance (est = d_i - d_j, var = V_ii + V_jj - 2 V_ij, qnorm(0.975)),
// no random draws, with a CSV export. References: netmeta 3.4-0 (netmeta + netleague, fixture
// bayesian-nma-league-r-validation.json, written by bayesian-nma-league-r-validation.R under webR: netmeta, netleague and
// the model written out in base R) and a closed-form
// hand check on a three-treatment tree that needs no software.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPage, text } from './helpers/page-vm.mjs';

const FX = JSON.parse(readFileSync(new URL('./bayesian-nma-league-r-validation.json', import.meta.url), 'utf8'));
const page = () => loadPage('bayesian-nma/index.html', { shared: ['shared/upper-tail.js'], pick: s => s.includes('function fitNMA(') });
const src = c => c.t1.map((a, i) => `${a}, ${c.t2[i]}, ${c.te[i]}, ${c.se[i]}`).join('\n');
const run = (p, source, ref = 'A', dir = 'negative') => {
  p.el('src').value = source; p.el('ref').value = ref; p.el('direction').value = dir; p.fire('btn-run');
  return p.ctx.__almLastBNMA();
};
const stats = { base: 0, est: 0, lo: 0, hi: 0, netleague: 0 };
const bump = (k, v) => { if (v > stats[k]) stats[k] = v; };

test('league fixture: 12 netmeta networks, every cell, z = qnorm(0.975)', () => {
  assert.equal(FX.cases.length, 12);
  assert.match(FX.netmeta, /^3\.4/);
  assert.ok(Math.abs(FX.z - 1.959963984540054) < 1e-15);
});

test('the quick analysis has a league table with a CSV export (the dictated sentence)', () => {
  const p = page();
  assert.match(p.html, /id="league"/, 'a league table container');
  assert.match(p.html, /id="btn-league-csv"/, 'an export button');
  const r = run(p, 'A, B, -0.30, 0.10\nA, C, -0.20, 0.12\nB, C, 0.10, 0.11\nB, C, 0.12, 0.10');
  assert.ok(r.league && Array.isArray(r.league.cells), 'results carry the league table (so the page export has it)');
  assert.equal(r.league.cells.length, 3 * 2);
  assert.match(p.html, /League table \(all pairwise comparisons\)/);
  assert.match(text(p.el('league').innerHTML), /row treatment versus the column treatment/i);
});

test('league table cells equal netmeta and base R on every pair (TE.random, lower.random, upper.random)', () => {
  const p = page();
  for (const c of FX.cases) {
    const n = c.trts.length, sc = c.scale;
    const r = run(p, src(c), c.ref, 'negative');
    assert.equal(r.league.cells.length, n * (n - 1), c.id);
    const byPair = new Map(r.league.cells.map(x => [x.row + '\u0001' + x.col, x]));
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const x = byPair.get(c.trts[i] + '\u0001' + c.trts[j]);
      assert.ok(x, `${c.id}: no cell ${c.trts[i]} vs ${c.trts[j]}`);
      const k = i * n + j, tolB = Math.max(sc * 1e-9, 1e-12), tolN = sc * 1e-8;
      // (1) the model written out in base R: equal to rounding
      const bE = Math.abs(x.estimate - c.base.TE[k]), bL = Math.abs(x.lower - c.base.lower[k]), bU = Math.abs(x.upper - c.base.upper[k]);
      bump('base', Math.max(bE, bL, bU) / sc);
      assert.ok(bE <= tolB && bL <= tolB && bU <= tolB, `${c.id} ${c.trts[i]} vs ${c.trts[j]}: page ${x.estimate} [${x.lower}, ${x.upper}] vs base R ${c.base.TE[k]} [${c.base.lower[k]}, ${c.base.upper[k]}]`);
      // (2) netmeta: 1e-8 of the network's scale (netmeta's own solve is not exact below that on small-scale networks, see the header)
      const de = Math.abs(x.estimate - c.TE[k]), dl = Math.abs(x.lower - c.lower[k]), du = Math.abs(x.upper - c.upper[k]);
      bump('est', de / sc); bump('lo', dl / sc); bump('hi', du / sc);
      assert.ok(de <= tolN && dl <= tolN && du <= tolN,
        `${c.id} ${c.trts[i]} vs ${c.trts[j]}: page ${x.estimate} [${x.lower}, ${x.upper}] vs netmeta ${c.TE[k]} [${c.lower[k]}, ${c.upper[k]}]`);
      // antisymmetry of the same quantity
      const y = byPair.get(c.trts[j] + '\u0001' + c.trts[i]);
      assert.ok(Math.abs(x.estimate + y.estimate) <= tolB && Math.abs(x.lower + y.upper) <= tolB, `${c.id}: ${c.trts[i]}/${c.trts[j]} not mirrored`);
    }
  }
});

test('league table agrees with the numbers netleague itself prints (lower triangle: column vs row)', () => {
  const p = page();
  const parse = s => { const m = /^\s*(-?[\d.eE+-]+) \(\s*(-?[\d.eE+-]+) to\s+(-?[\d.eE+-]+)\)$/.exec(s); return m && m.slice(1).map(Number); };
  let n = 0;
  for (const c of FX.cases) {
    const nt = c.trts.length, sc = c.scale;
    c.trts.forEach((t, i) => assert.equal(c.netleague[i * nt + i], t, `${c.id}: netleague diagonal`));
    const r = run(p, src(c), c.ref, 'negative');
    const by = new Map(r.league.cells.map(x => [x.row + '\u0001' + x.col, x]));
    for (let row = 0; row < nt; row++) for (let col = 0; col < row; col++) {
      const v = parse(c.netleague[row * nt + col]);
      assert.ok(v, `${c.id}: unreadable netleague cell "${c.netleague[row * nt + col]}"`);
      // netleague's lower-triangle cell (row, col) is the effect of the column treatment versus the row treatment
      const x = by.get(c.trts[col] + '\u0001' + c.trts[row]);
      const d = Math.max(Math.abs(x.estimate - v[0]), Math.abs(x.lower - v[1]), Math.abs(x.upper - v[2])); bump('netleague', d / sc);
      assert.ok(d <= sc * 1e-7 + 1e-9,  // netleague prints about 9 decimals whatever the scale, and carries netmeta's own 1e-8 error; the exact comparison is the previous test
         `${c.id} ${c.trts[col]} vs ${c.trts[row]}: page ${x.estimate} [${x.lower}, ${x.upper}] vs netleague ${v}`);
      n++;
    }
  }
  assert.ok(n >= 60, `netleague cells compared: ${n}`);
});

test('closed form on a tree (no software): A-B -0.30 (se 0.10), A-C -0.20 (se 0.12) gives B vs C = +0.10 (d_B = +0.30, d_C = +0.20 against A), se sqrt(0.01+0.0144)', () => {
  const p = page();
  const r = run(p, 'A, B, -0.30, 0.10\nA, C, -0.20, 0.12', 'A');
  const get = (a, b) => r.league.cells.find(x => x.row === a && x.col === b);
  const se = Math.sqrt(0.10 ** 2 + 0.12 ** 2), z = 1.959963984540054;
  const bc = get('B', 'C');
  assert.ok(Math.abs(bc.estimate - 0.10) < 1e-12);
  assert.ok(Math.abs(bc.se - se) < 1e-12);
  assert.ok(Math.abs(bc.lower - (0.10 - z * se)) < 1e-12 && Math.abs(bc.upper - (0.10 + z * se)) < 1e-12);
  const ab = get('A', 'B');
  assert.ok(Math.abs(ab.estimate + 0.30) < 1e-12 && Math.abs(ab.se - 0.10) < 1e-12 && Math.abs(ab.lower - (-0.30 - z * 0.10)) < 1e-12);
  const ca = get('C', 'A');
  assert.ok(Math.abs(ca.estimate - 0.20) < 1e-12 && Math.abs(ca.se - 0.12) < 1e-12);
});

test('the rendered table lists every treatment and the printed numbers; order follows SUCRA', () => {
  const p = page();
  const r = run(p, 'A, B, -0.30, 0.10\nA, C, -0.20, 0.12\nB, C, 0.10, 0.11\nB, D, -0.25, 0.18\nC, D, -0.35, 0.14', 'A');
  const html = p.el('league').innerHTML, t = text(html);
  assert.equal((html.match(/<table/g) || []).length, 1);
  for (const x of r.league.cells) {
    assert.ok(t.includes(x.estimate.toFixed(3)), `estimate ${x.estimate.toFixed(3)} for ${x.row} vs ${x.col} not shown`);
  }
  assert.deepEqual(r.league.order, r.sucra.map(s => s.treatment), 'rows and columns follow the SUCRA order');
  assert.match(t, /row treatment versus the column treatment/i);
  assert.match(t, /no random draws|exact/i);
});

test('CSV export: one row per ordered pair, same numbers, names quoted', () => {
  const p = page();
  run(p, 'Drug X, B2, -0.30, 0.10\nDrug X, C, -0.20, 0.12', 'Drug X');
  const csv = p.ctx.__almLeagueCsv();
  const lines = csv.trim().split('\n');
  assert.equal(lines[0], 'row,column,estimate,se,lower95,upper95');
  assert.equal(lines.length, 1 + 3 * 2);
  assert.ok(lines.some(l => l.startsWith('"Drug X","B2",')));
  const ab = lines.find(l => l.startsWith('"B2","C",')).split(',');
  assert.ok(Math.abs(Number(ab[2]) - 0.10) < 1e-12);
});

test('a refused or too-small input leaves no stale league table', () => {
  const p = page();
  run(p, 'A, B, -0.30, 0.10\nA, C, -0.20, 0.12');
  assert.ok(p.el('league').innerHTML.length > 0);
  run(p, 'A, B, -0.30, x');
  assert.equal(p.el('league').innerHTML, '');
  run(p, 'A, B, -0.30, 0.10\nA, C, -0.20, 0.12');
  run(p, 'A, B, -0.3, 0.1\nC, D, -0.2, 0.12');  // disconnected
  assert.equal(p.el('league').innerHTML, '');
});

test('no random draws on the quick analysis; the sentence of the page says the league table is exact', () => {
  const p = page();
  assert.doesNotMatch(p.html, /Math\.random|mulberry32/);
  const a = JSON.stringify(run(p, 'A, B, -0.30, 0.10\nA, C, -0.20, 0.12\nB, C, 0.1, 0.1').league);
  const b = JSON.stringify(run(p, 'A, B, -0.30, 0.10\nA, C, -0.20, 0.12\nB, C, 0.1, 0.1').league);
  assert.notEqual(a, undefined);
  assert.equal(a, b);
});

test('league: largest differences (printed for the record)', () => {
  console.log('bayesian-nma league max differences (relative to the scale of each network):', JSON.stringify(stats));
});
