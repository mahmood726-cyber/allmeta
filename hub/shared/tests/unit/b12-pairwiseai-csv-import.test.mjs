// Pairwise AI CSV import against main's importer (review of #906, round 2). Main's importer is the baseline: each
// column is found by its own name, a field without one is read by its place (study 0, events T 1, N T 2, events C 3,
// N C 4), and the study comes from column 0. For every header of five names (all orders) from study, trial, name,
// ai, bi, ci, di, n1, n2, n1i, n2i, events_t, n_t, events_c, n_c and the unknown names x, notes, patients, year
// (plus 50,000 seeded six-name headers), the PR reads each header as the test's own table of meanings says, and
// differs from main only where main read it wrongly, in the classes listed in MAIN_MISREADS.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { checkImporter, mainImport, MAIN_MISREADS } from './helpers/pairwise-csv-baseline.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../Pairwiseai');
const P = 'TruthCert-PairwisePro-v1.0-', E = 'e156-submission/assets/';
const BUILDS = ['app.js', 'app.min.js', `${P}bundle.html`, `${P}dist.html`, `${P}min.html`, `${P}optimized.html`,
  'pairwise-pro-v2_2_evalue (5).html', `${E}Main screen.html`, `${E}${P}bundle.html`, `${E}${P}dist.html`,
  `${E}${P}min.html`, `${E}${P}optimized.html`, `${E}pairwise-pro-v2_2_evalue (5).html`];
function fn(s, name) {
  const i = s.indexOf(`function ${name}(`);
  if (i < 0) return '';
  for (let d = 0, j = s.indexOf('{', s.indexOf(')', i)); j < s.length; j++) {
    if (s[j] === '{') d++;
    else if (s[j] === '}' && --d === 0) return s.slice(i, j + 1);
  }
  return '';
}
const code = f => { const s = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n'); return fn(s, 'pairwiseCsvColumns') + '\n' + fn(s, 'pairwiseCsvImport'); };
const load = src => { const c = vm.createContext({}); vm.runInContext(src, c); return c; };

test('every build reads a CSV with the same importer, and its import handler uses it', () => {
  const texts = new Set(BUILDS.map(f => code(f).replace(/^[ \t]+/gm, '')));
  assert.equal(texts.size, 1, 'the builds carry different importers');
  for (const f of BUILDS) {
    const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.equal((s.match(/pairwiseCsvImport\(String\(/g) || []).length, 1, f);
    assert.doesNotMatch(s, /e\.includes\("n"\) ?&& ?e\.includes\("t"\)/, f + ': the old substring rule is still there');
  }
});

test('the reviewed headers: each name on its own, unknown labels from column 0, metafor cells', () => {
  const c = load(code('app.js'));
  const rows = t => JSON.parse(JSON.stringify(c.pairwiseCsvImport(t)));
  // #906 round 2: "ai" was ignored unless all four of ai, n1, bi, n2 were present, and n1 was read twice
  assert.deepEqual(rows('study,n1,ai,bi,n_c\nA,100,10,20,110').rows, [{ name: 'A', events_t: 10, n_t: 100, events_c: 20, n_c: 110 }]);
  assert.deepEqual(mainImport('study,n1,ai,bi,n_c\nA,100,10,20,110').rows, rows('study,n1,ai,bi,n_c\nA,100,10,20,110').rows);
  // #926 round 2 (same importer class): an unrecognised label column is column 0, as main read it
  assert.deepEqual(rows('trial,events_t,n_t,events_c,n_c\nSmith 2001,1,10,2,10\nJones 2002,2,20,4,20').rows.map(r => r.name), ['Smith 2001', 'Jones 2002']);
  // metafor's cells: totals are events + non-events
  assert.deepEqual(rows('study,ai,bi,ci,di\nA,1,9,2,8').rows, [{ name: 'A', events_t: 1, n_t: 10, events_c: 2, n_c: 10 }]);
  // main's own export header, which main misread (N T from "events_t", N C from "events_c")
  assert.deepEqual(rows('Study,Events_T,N_T,Events_C,N_C\nA,1,10,2,20').rows, [{ name: 'A', events_t: 1, n_t: 10, events_c: 2, n_c: 20 }]);
  assert.deepEqual(mainImport('Study,Events_T,N_T,Events_C,N_C\nA,1,10,2,20').rows, [{ name: 'A', events_t: 1, n_t: 1, events_c: 2, n_c: 2 }]);
  // a field without a name is read by its place, as main did, and the user is told
  const p = rows('study,x,y,z,w\nA,1,10,2,20');
  assert.deepEqual(p.rows, mainImport('study,x,y,z,w\nA,1,10,2,20').rows);
  assert.equal(p.byPlace, true);
  assert.equal(rows('study,ai,n1,bi,n2\nA,1,10,2,20').byPlace, false);
});

test('every header main read the same as main; every other one only where main misread it', () => {
  const c = load(code('app.js'));
  const r = checkImporter(t => c.pairwiseCsvImport(t));
  assert.deepEqual(r.bad, [], 'headers read wrongly, or differently from main where main was right');
  assert.equal(r.n, 1395360 + 50000);
  // every difference is one of main's misreads, and each listed class does occur
  assert.deepEqual([...r.classes.keys()].sort(), [...MAIN_MISREADS].sort());
  // most headers read as main did
  assert.ok(r.equal > 290000, String(r.equal));
});

test('the check fails on the importer it replaced (control)', () => {
  // the round-1 importer (7ab3aca1): aliases only when ai, n1, bi/ci and n2 were all present
  const old = load(`function pairwiseCsvColumns(header) {
  const low = header.map(h => String(h).trim().toLowerCase()),
    alias = { ai: ["ai"], n1i: ["n1i", "n1"], ci: low.includes("ci") ? ["ci"] : ["bi"], n2i: ["n2i", "n2"] },
    bare = Object.values(alias).every(a => a.some(x => low.includes(x))); const tok = header.map(h => String(h).trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^(events?|n|total)(t|c|1|2)i?$/, "$1_$2").split("_").filter(x => x)),
    has = (w, re) => w.some(x => re.test(x)),
    T = /^(t|tx|trt|treat.*|exp|experimental|int|interv.*|active|1)$/, C = /^(c|ctl|ctrl|control.*|comp.*|plac.*|2)$/,
    E = /^(events?|deaths?|cases?)$/, N = /^(n|totals?|size|sample|patients|participants)$/,
    find = (exact, ev, arm, other) => {
      const i = bare ? low.findIndex(h => alias[exact].includes(h)) : -1;
      return i >= 0 ? i : tok.findIndex(w => (ev ? has(w, E) && !has(w, /^(non|no|without)$/) : has(w, N) && !has(w, E)) && has(w, arm) && !has(w, other))
    };
  return [header.findIndex(h => /study|name|author/.test(String(h).toLowerCase())), find("ai", !0, T, C), find("n1i", !1, T, C), find("ci", !0, C, T), find("n2i", !1, C, T)]
}
function pairwiseCsvImport(n) {
  const a = n.split("\\n").filter(e => e.trim()), s = n.includes("\\t") ? "\\t" : ",", rows = [];
  const [r, o, l, d, c] = pairwiseCsvColumns(a[0].split(s).map(e => e.trim().toLowerCase().replace(/"/g, "")));
  a.slice(1).forEach(e => { const t = e.split(s).map(e => e.trim().replace(/"/g, "")); if (t.length >= 5) { const e = r >= 0 ? t[r] : t[0], n = parseInt(o >= 0 ? t[o] : t[1]) || 0, a = parseInt(l >= 0 ? t[l] : t[2]) || 0, s = parseInt(d >= 0 ? t[d] : t[3]) || 0, i = parseInt(c >= 0 ? t[c] : t[4]) || 0; (a > 0 || i > 0) && rows.push({ name: e, events_t: n, n_t: a, events_c: s, n_c: i }) } });
  return { rows };
}`);
  const r = checkImporter(t => old.pairwiseCsvImport(t), { sample6: 0 });
  assert.ok(r.bad.length > 0, 'the property must reject the round-1 importer');
  assert.ok(r.bad.some(b => b.startsWith('study,n1,ai,bi,n_c:') || /n1.*ai/.test(b)), r.bad.slice(0, 3).join('\n'));
});
