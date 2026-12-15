// Pairwise AI CSV import against main's importer (review of #906, round 2). Main's importer is the baseline: each
// column is found by its own name, a field without one is read by its place (study 0, events T 1, N T 2, events C 3,
// N C 4), and the study comes from column 0. For every header of five names (all orders) from study, trial, name,
// ai, bi, ci, di, n1, n2, n1i, n2i, events_t, n_t, events_c, n_c and the unknown names x, notes, patients, year
// (plus 50,000 seeded six-name headers in random case with some cells that are not counts, and 20,000 with a CI
// column holding a range), the PR reads each header as main did, except where main misread it: the oracle is main's
// importer with one justified rule per misread (MAIN_MISREADS, in helpers/pairwise-csv-baseline.mjs).
// Round 3: a column named ci made bi the non-events, so `Study,ai,n1,bi,n2,CI` with 0.2-0.9 in CI imported 0 control
// events. metafor's cells are read only when ai, bi, ci and di all hold counts and no totals are given, and a cell
// that is not a whole number is never read as a count.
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
const code = f => { const s = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n'); return ['pairwiseCsvColumns', 'pairwiseCsvCount', 'pairwiseCsvImport'].map(n => fn(s, n)).join('\n'); };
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

test('a CI column is not a count, and does not turn bi into non-events (review of #906, round 3)', () => {
  const c = load(code('app.js'));
  const rows = t => JSON.parse(JSON.stringify(c.pairwiseCsvImport(t)));
  // Codex: main imported 20 control events; round 2 imported 0, with no warning
  for (const ci of ['CI', 'Ci', 'ci']) {
    const t = `Study,ai,n1,bi,n2,${ci}\nA,10,100,20,110,0.2-0.9`;
    assert.deepEqual(rows(t).rows, [{ name: 'A', events_t: 10, n_t: 100, events_c: 20, n_c: 110 }], ci);
    assert.deepEqual(rows(t).rows, mainImport(t).rows, ci);
  }
  // all four of ai, bi, ci, di, but ci holds a range: not metafor's cells, so bi is the control events as on main
  assert.deepEqual(rows('Study,ai,bi,ci,di\nA,1,9,0.2-0.9,8').rows, mainImport('Study,ai,bi,ci,di\nA,1,9,0.2-0.9,8').rows);
  // totals given: bi is the control events even with all four cell names
  assert.deepEqual(rows('study,ai,bi,ci,di,n1,n2\nA,1,2,3,4,10,20').rows, [{ name: 'A', events_t: 1, n_t: 10, events_c: 2, n_c: 20 }]);
  // metafor's cells in any case
  assert.deepEqual(rows('Study,AI,Bi,CI,dI\nA,1,9,2,8').rows, [{ name: 'A', events_t: 1, n_t: 10, events_c: 2, n_c: 10 }]);
  // a count that is not a whole number: the row is left out and named, the others are read
  const p = rows('study,events_t,n_t,events_c,n_c\nA,1,10,2-3,20\nB,1,10,2,20\nC,1,12.5,2,20');
  assert.deepEqual(p.rows.map(r => r.name), ['B']);
  assert.deepEqual(p.skipped, ['A', 'C']);
  assert.match(p.note, /Left out 2 row\(s\) with a count that is not a whole number: A, C/);
  assert.equal(rows('study,events_t,n_t,events_c,n_c\nB,1,10,2,20').note, '');
  // each build's import handler tells the user
  for (const f of BUILDS) assert.match(fs.readFileSync(path.join(ROOT, f), 'utf8'), /alert\(`Imported \$\{(p|imp)\.rows\.length\} studies from \$\{(t|file)\.name\}` \+ (p|imp)\.note\)/, f);
});

test('every header main read the same as main; every other one only where main misread it', () => {
  const c = load(code('app.js'));
  const r = checkImporter(t => c.pairwiseCsvImport(t));
  assert.deepEqual(r.bad, [], 'headers read wrongly, or differently from main where main was right');
  assert.equal(r.n, 1395360 + 50000 + 20000);
  // every difference is one of main's misreads, and each listed class does occur
  assert.deepEqual([...r.classes.keys()].sort(), [...MAIN_MISREADS].sort());
  // most headers read as main did
  // most headers read as main did (255,576 of 1,465,360 with round 3's sample; a reading of ci as metafor's control
  // events where main read place 3 is one of the listed misreads, so fewer are equal than in round 2)
  assert.ok(r.equal > 250000, String(r.equal));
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
  const r = checkImporter(t => old.pairwiseCsvImport(t), { sample6: 0, sampleCi: 0 });
  assert.ok(r.bad.length > 0, 'the property must reject the round-1 importer');
  assert.ok(r.bad.some(b => b.startsWith('study,n1,ai,bi,n_c:') || /n1.*ai/.test(b)), r.bad.slice(0, 3).join('\n'));
});

test('the check fails on the round-2 importer, which read a CI column as metafor\'s ci (control)', () => {
  // 6faf43ed: cells = low.includes("ci")
  const r2 = load(`function pairwiseCsvColumns(header) {
  const low = header.map(h => String(h).trim().toLowerCase().replace(/"/g, "")),
    tok = low.map(h => h.replace(/[^a-z0-9]+/g, "_").replace(/^(events?|n|total)(t|c|1|2)i?$/, "$1_$2").split("_").filter(x => x)),
    has = (w, re) => w.some(x => re.test(x)),
    T = /^(t|tx|trt|treat.*|exp|experimental|int|interv.*|active|1)$/,
    C = /^(c|ctl|ctrl|control.*|comp.*|plac.*|2)$/,
    E = /^(events?|deaths?|cases?)$/,
    N = /^(n|totals?|size|sample|patients|participants)$/,
    cells = low.includes("ci"),
    // the names the importer always read come first, then metafor's other names and names such as "Control N"
    old = { et: ["events_t", "ai"], nt: ["n_t", "n1"], ec: cells ? ["events_c"] : ["events_c", "bi"], nc: ["n_c", "n2"] },
    named = { et: [], nt: ["n1i"], ec: cells ? ["ci"] : [], nc: ["n2i"] },
    arm = (f, ev, a, b) => {
      const i = low.findIndex(h => old[f].includes(h));
      return i >= 0 ? i : low.findIndex((h, i) => named[f].includes(h) || (ev ? has(tok[i], E) && !has(tok[i], /^(non|no|without)$/) : has(tok[i], N) && !has(tok[i], E)) && has(tok[i], a) && !has(tok[i], b))
    },
    label = low.findIndex(h => /study|name|author/.test(h));
  return [label >= 0 ? label : low.findIndex(h => /^trial$/.test(h)), arm("et", !0, T, C), arm("nt", !1, T, C), arm("ec", !0, C, T), arm("nc", !1, C, T), cells ? low.indexOf("bi") : -1, low.indexOf("di")]
}

// An imported 2x2 CSV as rows of the study table, read as the importer always read it (a row needs five cells,
// counts are whole numbers, a row with no participants is skipped), with the columns found by pairwiseCsvColumns.
// A field without a name is read by its place (study, events T, N T, events C, N C) and byPlace says so; a total
// that is not given is events + non-events when the file has both.
function pairwiseCsvImport(text) {
  const lines = text.split("\\n").filter(e => e.trim());
  if (lines.length < 2) return null;
  const sep = text.includes("\\t") ? "\\t" : ",",
    [r, o, l, d, c, b, di] = pairwiseCsvColumns(lines[0].split(sep)),
    sumT = l < 0 && o >= 0 && b >= 0, sumC = c < 0 && d >= 0 && di >= 0,
    rows = [];
  lines.slice(1).forEach(e => {
    const t = e.split(sep).map(e => e.trim().replace(/"/g, ""));
    if (t.length < 5) return;
    const int = k => parseInt(t[k]) || 0,
      n = int(o >= 0 ? o : 1), a = sumT ? n + int(b) : int(l >= 0 ? l : 2),
      s = int(d >= 0 ? d : 3), i = sumC ? s + int(di) : int(c >= 0 ? c : 4);
    (a > 0 || i > 0) && rows.push({ name: r >= 0 ? t[r] : t[0], events_t: n, n_t: a, events_c: s, n_c: i })
  });
  return { rows, byPlace: o < 0 || l < 0 && !sumT || d < 0 || c < 0 && !sumC }
}`);
  const r = checkImporter(t => r2.pairwiseCsvImport(t), { sample6: 0, sampleCi: 3000 });
  assert.ok(r.bad.some(b => /^Study,.*\bCI\b|^.*,(CI|Ci|ci),/.test(b)), r.bad.slice(0, 3).join('\n'));
  assert.equal(r2.pairwiseCsvImport('Study,ai,n1,bi,n2,CI\nA,10,100,20,110,0.2-0.9').rows[0].events_c, 0);
});
