// The CSV importer of Pairwise AI and Truthcert1 as it was on main (origin/main ed6c69db, Pairwiseai/app.js and
// Truthcert1/app.min.js, the importCsvBtn handler; addStudyRow -> rows.push), kept here as the fixed baseline that
// a rewritten importer is checked against. It is pinned on purpose: it must not follow later changes to the pages.
export function mainImport(n) {
  const a = n.split("\n").filter(e => e.trim());
  if (a.length < 2) return null;
  const s = n.includes("\t") ? "\t" : ",", rows = [];
  const i = a[0].split(s).map(e => e.trim().toLowerCase().replace(/"/g, "")),
    r = i.findIndex(e => e.includes("study") || e.includes("name") || e.includes("author")),
    o = i.findIndex(e => e.includes("event") && e.includes("t") || "events_t" === e || "ai" === e),
    l = i.findIndex(e => e.includes("n") && e.includes("t") || "n_t" === e || "n1" === e),
    d = i.findIndex(e => e.includes("event") && e.includes("c") || "events_c" === e || "bi" === e),
    c = i.findIndex(e => e.includes("n") && e.includes("c") || "n_c" === e || "n2" === e);
  a.slice(1).forEach(e => {
    const t = e.split(s).map(e => e.trim().replace(/"/g, ""));
    if (t.length >= 5) {
      const e = r >= 0 ? t[r] : t[0], n = parseInt(o >= 0 ? t[o] : t[1]) || 0, a = parseInt(l >= 0 ? t[l] : t[2]) || 0,
        s = parseInt(d >= 0 ? t[d] : t[3]) || 0, i = parseInt(c >= 0 ? t[c] : t[4]) || 0;
      (a > 0 || i > 0) && rows.push({ name: e, events_t: n, n_t: a, events_c: s, n_c: i });
    }
  });
  return { rows, idx: [r, o, l, d, c] };
}

// The oracle is main's importer itself. A rewritten importer must give main's rows for every header, except where one of
// the rules below says main misread the header; each rule names the field, says why main was wrong, and says where the
// value comes from instead. Nothing else may differ.
export const NAMED = ['study', 'trial', 'name', 'ai', 'bi', 'ci', 'di', 'n1', 'n2', 'n1i', 'n2i', 'events_t', 'n_t', 'events_c', 'n_c'];
export const UNKNOWN = ['x', 'notes', 'patients', 'year'];
const NAMES = [...NAMED, ...UNKNOWN];
const FIELDS = ['name', 'events_t', 'n_t', 'events_c', 'n_c'];
// a count is a whole number (or blank, which main and the rewrite both read as 0)
const isCount = v => /^(\d+(\.0*)?)?$/.test(String(v ?? '').trim());

// Where each field of main's reading comes from: a column, or the sum of two (events + non-events).
function expected(head, cells) {
  const L = head.map(h => String(h).trim().toLowerCase()), M = mainImport(head.join(',') + '\n' + cells.join(',')), mi = M.idx;
  const first = names => L.findIndex(h => names.includes(h)), has = n => L.includes(n);
  // metafor's cells only when ai, bi, ci, di are all there and hold counts, and the file gives no totals
  const CELLS = ['ai', 'bi', 'ci', 'di'].every(x => has(x) && isCount(cells[L.indexOf(x)])) &&
    !['n1', 'n2', 'n1i', 'n2i', 'n_t', 'n_c'].some(has);
  const src = { name: mi[0] >= 0 ? mi[0] : 0, events_t: mi[1] >= 0 ? mi[1] : 1, n_t: mi[2] >= 0 ? mi[2] : 2, events_c: mi[3] >= 0 ? mi[3] : 3, n_c: mi[4] >= 0 ? mi[4] : 4 };
  const why = [];
  const fix = (cls, f, to) => { why.push(cls); src[f] = to; };
  // the correct column for a total: its own names (main's first), then the name main did not know, then events +
  // non-events in metafor's cells, then the place main read
  const total = (f, own, nw, ev, non, place) => { const o = first(own); return o >= 0 ? o : has(nw) ? L.indexOf(nw) : CELLS ? [src[ev], L.indexOf(non)] : place; };

  // name: a column called "trial" is the study label; main looked only for study / name / author and read column 0
  if (mi[0] < 0 && has('trial')) fix('name: main does not know "trial" and read column 0', 'name', L.indexOf('trial'));
  // events T: main's substring rule (contains "event" and "t") took a column that is not treatment events
  if (mi[1] >= 0 && !['events_t', 'ai'].includes(L[mi[1]])) {
    const o = first(['events_t', 'ai']); fix(`events_t: main's substring rule took "${L[mi[1]]}"`, 'events_t', o >= 0 ? o : 1);
  }
  // events C, metafor's cells: bi is the treatment non-events and ci the control events; main read bi, or the place
  if (CELLS && L[mi[3]] === 'bi') fix('events_c: main read bi (non-events T in a file of metafor cells) as events C', 'events_c', has('events_c') ? L.indexOf('events_c') : L.indexOf('ci'));
  // events C, metafor's ai, n1i, ci, n2i: with no bi, a ci column of counts is the control events; main read place 3
  else if (mi[3] < 0 && !has('bi') && has('ci') && isCount(cells[L.indexOf('ci')])) fix('events_c: main does not know "ci" (metafor\'s control events) and read place 3', 'events_c', L.indexOf('ci'));
  // N T and N C: the substring rule ("n" and "t" / "c") took a column that is not a total; or main did not know the
  // name; or the file gives events + non-events
  for (const [f, own, nw, ev, non, place, k] of [['n_t', ['n_t', 'n1'], 'n1i', 'events_t', 'bi', 2, 2], ['n_c', ['n_c', 'n2'], 'n2i', 'events_c', 'di', 4, 4]]) {
    if (mi[k] >= 0 && !own.includes(L[mi[k]])) fix(`${f}: main's substring rule took "${L[mi[k]]}"`, f, total(f, own, nw, ev, non, place));
    else if (mi[k] < 0 && has(nw)) fix(`${f}: main does not know "${nw}" and read place ${place}`, f, L.indexOf(nw));
    else if (mi[k] < 0 && CELLS) fix(`${f}: main read place ${place} where the file gives events + ${non}`, f, [src[ev], L.indexOf(non)]);
  }
  // a cell that is not a whole number (a range such as 0.2-0.9, text, 12.5) is never a count; main read it as one
  const used = FIELDS.slice(1).flatMap(f => [].concat(src[f]));
  if (!used.every(j => isCount(cells[j]))) {
    if (M.rows.length) why.push('row: main read a cell that is not a whole number as a count');
    return { rows: [], why, main: M };
  }
  const v = j => [].concat(j).reduce((s, x) => s + (parseInt(cells[x]) || 0), 0);
  const row = { name: cells[src.name], events_t: v(src.events_t), n_t: v(src.n_t), events_c: v(src.events_c), n_c: v(src.n_c) };
  return { rows: row.n_t > 0 || row.n_c > 0 ? [row] : [], why, main: M };
}
const same = (a, b) => a.length === b.length && a.every((r, i) => FIELDS.every(f => r[f] === b[i][f]));

// Every header of five different names from NAMES in every order (1,395,360), with whole-number cells; `sample6` seeded
// six-name headers with each name in a random case (CI, Ci, ci) and some cells that are not counts (a range, text,
// a decimal); and `sampleCi` six-name headers that always have a CI column holding a range such as 0.2-0.9.
// importer(text) -> {rows}. Returns the headers it read differently from the oracle and, by rule, how often each of
// main's misreads occurred.
export function checkImporter(importer, { sample6 = 50000, sampleCi = 20000, seed = 7 } = {}) {
  let n = 0, equal = 0; const bad = [], classes = new Map();
  const one = (head, cells) => {
    n++;
    const text = head.join(',') + '\n' + cells.join(','), E = expected(head, cells), P = importer(text), pr = (P && P.rows) || [];
    if (!same(pr, E.rows)) { bad.length < 50 && bad.push(`${text.replace('\n', ' | ')}: read ${JSON.stringify(pr)}, expected ${JSON.stringify(E.rows)} (${E.why.join('; ') || 'as main'})`); return; }
    if (!E.why.length) { equal++; return; }
    for (const cls of E.why) { const c = classes.get(cls) || { count: 0, example: text }; c.count++; classes.set(cls, c); }
  };
  const num = head => head.map((_, j) => String(3 + 7 * j));
  const rec = (pre, used) => {
    if (pre.length === 5) return one(pre.slice(), num(pre));
    for (let i = 0; i < NAMES.length; i++) if (!used[i]) { used[i] = 1; pre.push(NAMES[i]); rec(pre, used); pre.pop(); used[i] = 0; }
  };
  rec([], []);
  let s = seed; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const CASE = [h => h, h => h.toUpperCase(), h => h[0].toUpperCase() + h.slice(1)];
  const NOT_COUNT = ['0.2-0.9', 'see text', '12.5', 'n/a'];
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const draw = (k, must) => { const pool = NAMES.filter(x => x !== must), h = must ? [must] : []; while (h.length < k) h.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]); return shuffle(h); };
  for (let q = 0; q < sample6; q++) {
    const h = draw(6), cells = num(h).map(c => rnd() < 0.12 ? NOT_COUNT[Math.floor(rnd() * NOT_COUNT.length)] : c);
    one(h.map(x => CASE[Math.floor(rnd() * 3)](x)), cells);
  }
  for (let q = 0; q < sampleCi; q++) {
    const h = draw(6, 'ci'), cells = num(h).map((c, j) => h[j] === 'ci' ? '0.2-0.9' : c);
    one(h.map(x => x === 'ci' ? ['CI', 'Ci', 'ci'][q % 3] : x), cells);
  }
  return { n, equal, bad, classes };
}

// main's misreads, one rule each in `expected` (with why). A rewritten importer may differ from main only by these,
// and the property must see each of them (so none of the rules is dead).
export const MAIN_MISREADS = [
  'events_c: main read bi (non-events T in a file of metafor cells) as events C',
  'events_c: main does not know "ci" (metafor\'s control events) and read place 3',
  'events_t: main\'s substring rule took "events_c"',
  'n_c: main does not know "n2i" and read place 4',
  'n_c: main read place 4 where the file gives events + di',
  'n_c: main\'s substring rule took "events_c"',
  'n_t: main does not know "n1i" and read place 2',
  'n_t: main read place 2 where the file gives events + bi',
  'n_t: main\'s substring rule took "events_c"',
  'n_t: main\'s substring rule took "events_t"',
  'n_t: main\'s substring rule took "notes"',
  'n_t: main\'s substring rule took "patients"',
  'name: main does not know "trial" and read column 0',
  'row: main read a cell that is not a whole number as a count',
];
