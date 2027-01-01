// R-bug bench, lane nm-comp: nma rare-events panel (netmetabin-panel.js). Pins that the panel does not show these
// specific fault classes on the tested inputs: results that depend on the order of arm lines or on how treatment
// names sort; a comparison whose sign does not follow its two named treatments; studies with no events or missing
// counts silently analysed; study labels or treatment names merged when they differ.
// Register rows (netmeta_issue_register.csv): 13, 35, 36, 37, 39, 57, 59, 60.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const NB = require('../../../../nma/netmetabin-panel.js');

function lcg(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function shuffle(a, r) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
// Synthetic counts; includes a three-arm trial and individual zero-event arms.
const EXAMPLES = {
  triangle: 's1, A, 0, 100\ns1, B, 4, 110\ns2, B, 3, 120\ns2, C, 5, 100\ns3, A, 2, 90\ns3, C, 6, 115\ns4, A, 1, 100\ns4, B, 5, 100\ns4, C, 3, 100',
  replicated: 't1, A, 1, 100\nt1, B, 5, 110\nt2, B, 0, 120\nt2, C, 4, 100\nt3, A, 3, 90\nt3, C, 6, 115\nt4, A, 2, 100\nt4, B, 4, 100\nt5, A, 1, 105\nt5, C, 3, 95'
};
const CASES = [];
for (const name of Object.keys(EXAMPLES)) for (const method of ['MH', 'NCH']) for (const ccPooled of [false, true]) CASES.push({ name, method, ccPooled });
// league table of fit r re-indexed to the treatment order of r0 (map: r0 name -> r name)
function leagueDiff(r0, r, map) {
  let m = 0;
  r0.trts.forEach((t, i) => r0.trts.forEach((u, j) => {
    if (i === j) return;
    const a = r.trts.indexOf(map(t)), b = r.trts.indexOf(map(u));
    assert.ok(a >= 0 && b >= 0, `treatment ${t} / ${u} is in both fits`);
    m = Math.max(m, Math.abs(r.TE[a][b] - r0.TE[i][j]), Math.abs(r.seTE[a][b] - r0.seTE[i][j]));
  }));
  return m;
}

test('the order of the arm lines does not change the league table or the direct and indirect estimates', () => {
  for (const c of CASES) {
    const p = NB.parse(EXAMPLES[c.name]);
    const r0 = NB.fit(p.arms, c);
    assert.equal(r0.ok, true, `${c.name}/${c.method}: ${r0.error}`);
    let worst = 0;
    for (let s = 1; s <= 8; s++) {
      const r = NB.fit(shuffle(p.arms, lcg(s)), c);
      assert.equal(r.ok, true);
      worst = Math.max(worst, leagueDiff(r0, r, (t) => t));
      assert.equal(r.comparisons.length, r0.comparisons.length);
      r0.comparisons.forEach((x) => {
        const y = r.comparisons.find((d) => d.t1 === x.t1 && d.t2 === x.t2);
        assert.ok(y, `comparison ${x.t1} vs ${x.t2} keeps its direction`);
        for (const k of ['TE', 'seTE', 'TEdirect', 'seDirect', 'prop', 'TEindirect', 'seIndirect']) if (Number.isFinite(x[k])) worst = Math.max(worst, Math.abs(x[k] - y[k]));
      });
    }
    // MH is closed form; NCH is a Newton iteration whose path depends on the order of the design matrix
    assert.ok(worst < (c.method === 'MH' ? 1e-10 : 1e-6), `${c.name} ${c.method} cc=${c.ccPooled}: max difference ${worst}`);
  }
});

test('renaming treatments so that their sort order reverses flips each listed comparison and nothing else', () => {
  let ran = 0;
  for (const c of CASES) {
    const p = NB.parse(EXAMPLES[c.name]);
    const r0 = NB.fit(p.arms, c);
    assert.equal(r0.ok, true, `${c.name}/${c.method}: ${r0.error}`);
    ran++;
    const names = r0.prep.allTrts;
    const map = new Map(names.map((t, i) => [t, 'T' + String(names.length - i).padStart(2, '0') + ' ' + t]));
    const r2 = NB.fit(p.arms.map((a) => Object.assign({}, a, { treat: map.get(a.treat) })), c);
    assert.equal(r2.ok, true);
    const tol = c.method === 'MH' ? 1e-10 : 1e-6;
    assert.ok(leagueDiff(r0, r2, (t) => map.get(t)) < tol, `${c.name} ${c.method} league`);
    r0.comparisons.forEach((x) => {
      const y = r2.comparisons.find((d) => d.t1 === map.get(x.t2) && d.t2 === map.get(x.t1));
      assert.ok(y, `comparison ${x.t1} vs ${x.t2} is listed the other way round after renaming`);
      for (const [k, sg] of [['TE', -1], ['seTE', 1], ['TEdirect', -1], ['seDirect', 1], ['prop', 1], ['TEindirect', -1], ['seIndirect', 1]]) {
        if (Number.isFinite(x[k])) assert.ok(Math.abs(x[k] - sg * y[k]) < tol * 10, `${c.name} ${c.method} ${x.t1} vs ${x.t2} ${k}: ${x[k]} against ${sg * y[k]}`);
      }
    });
  }
  assert.ok(ran >= 4, 'the examples were fitted');
});

test('the league table is antisymmetric and each entry is row treatment against column treatment', () => {
  // two studies of B against A, both favouring A (fewer events): log OR of A against B is negative
  const p = NB.parse('1, B, 10, 100\n1, A, 5, 100\n2, B, 9, 100\n2, A, 3, 100');
  assert.deepEqual(p.errors, []);
  for (const method of ['MH', 'NCH']) {
    const r = NB.fit(p.arms, { method });
    assert.equal(r.ok, true);
    const a = r.trts.indexOf('A'), b = r.trts.indexOf('B');
    assert.ok(r.TE[a][b] < 0 && Math.abs(r.TE[a][b] + r.TE[b][a]) < 1e-12 && r.seTE[a][b] === r.seTE[b][a], method);
  }
  // MH for two treatments is the Mantel-Haenszel odds ratio
  const r = NB.fit(p.arms, { method: 'MH' });
  const num = 5 * 90 / 200 + 3 * 91 / 200, den = 10 * 95 / 200 + 9 * 97 / 200;
  assert.ok(Math.abs(r.TE[r.trts.indexOf('A')][r.trts.indexOf('B')] - Math.log(num / den)) < 1e-10);
});

test('a study without events is left out and named; a missing count is refused with its line', () => {
  const p = NB.parse('1, B, 10, 100\n1, A, 5, 100\n2, B, 0, 100\n2, A, 0, 100\n3, A, 4, 50\n3, B, 6, 50');
  const r = NB.fit(p.arms, { method: 'MH' });
  assert.equal(r.ok, true);
  assert.equal(r.k, 2);
  assert.match(JSON.stringify(r.excluded), /"2"/);
  const q = NB.fit(NB.parse('1, B, 10, 100\n1, A, 5, 100\n3, A, 4, 50\n3, B, 6, 50').arms, { method: 'MH' });
  assert.ok(Math.abs(q.TE[1][0] - r.TE[1][0]) < 1e-12, 'the study without events adds nothing');
  for (const bad of ['1, B, 10, 100\n1, A, , 100\n2, B, 9, 100\n2, A, 3, 100', '1, B, 10, 100\n1, A, NA, 100\n2, B, 9, 100\n2, A, 3, 100', '1, B, 10, \n1, A, 4, 100\n2, B, 9, 100\n2, A, 3, 100']) {
    const e = NB.parse(bad).errors;
    assert.ok(e.length >= 1 && /^Line [12]:/.test(e[0]), JSON.stringify(e));
  }
});

test('study labels and treatment names that differ are kept apart; the same arm twice in a study is refused', () => {
  const a = NB.parse('01, A, 10, 100\n1, B, 5, 100\n1, A, 3, 100\n01, B, 2, 100');
  assert.deepEqual(a.errors, []);
  assert.equal(NB.fit(a.arms, { method: 'MH' }).k, 2, '"01" and "1" are two studies');
  const b = NB.parse('1, b, 10, 100\n1, B, 5, 100\n2, b, 9, 100\n2, B, 3, 100');
  const rb = NB.fit(b.arms, { method: 'MH' });
  assert.deepEqual(rb.trts.slice().sort(), ['B', 'b']);
  const d = NB.parse('1, A , 10, 100\n1,A, 5, 100');
  assert.ok(d.errors.length >= 1 || NB.fit(d.arms, { method: 'MH' }).ok === false, 'one treatment twice in a study is not analysed');
  // numeric-looking names are names, not positions
  const n = NB.parse('s, 1, 10, 100\ns, 2, 5, 100\nt, 10, 3, 100\nt, 2, 2, 100\nu, 1, 3, 100\nu, 10, 2, 100');
  const rn = NB.fit(n.arms, { method: 'MH' });
  assert.equal(rn.ok, true);
  assert.deepEqual(rn.trts.slice().sort(), ['1', '10', '2']);
});
