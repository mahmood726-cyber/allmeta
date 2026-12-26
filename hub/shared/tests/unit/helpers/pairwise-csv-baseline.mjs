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
// the rules below says main misread the file; each rule names the field, says why main was wrong, and says where the
// value comes from instead. Nothing else may differ. The meaning of a column is decided by the header names alone
// (round 4): the cells only decide whether a row is read or left out.
export const NAMED = ['study', 'trial', 'name', 'ai', 'bi', 'ci', 'di', 'n1', 'n2', 'n1i', 'n2i', 'events_t', 'n_t', 'events_c', 'n_c'];
export const UNKNOWN = ['x', 'notes', 'patients', 'year'];
const NAMES = [...NAMED, ...UNKNOWN];
const FIELDS = ['name', 'events_t', 'n_t', 'events_c', 'n_c'];
// A count as main read it (review of #906, round 6: what main read as a number is kept): main's importer read a
// cell as parseInt(cell) || 0 (cells trimmed, quotes dropped). `value` is that number; null when parseInt has no
// number (a blank, NA, text: main put 0) or a negative one, the only cells that are never a count. `noted` when
// the number main read is not what the cell says as a number (12.5 read as 12, 0x10 as 16, 10abc as 10).
// The one exception (round 7, NOTATION below): a cell that is, as a decimal number, a whole number of zero or more
// written in another notation (1e1, 1.0e1, .5e1) has that value; main's parseInt read only its first digits (1, 1, 0).
const NOTATION = 'cell: a whole number written in another notation (1e1) is that number (10); main\'s parseInt read only its first digits (1)';
const mainCell = v => {
  const c = String(v ?? '').trim().replace(/"/g, ''), m = parseInt(c);
  // what the cell says as a decimal number: Number() of it, except where Number() reads another base (0x, 0b, 0o)
  // or a word (Infinity), or the cell is blank (Number('') is 0)
  const said = c === '' || /^[+-]?0[xbo]|infinity/i.test(c) ? NaN : Number(c);
  if (Number.isInteger(said) && said >= 0 && said !== m) return { value: said, noted: true, notation: true };
  if (!(m >= 0)) return null;
  return { value: m || 0, noted: said !== m };
};
const TOTAL_T = ['n_t', 'n1', 'n1i'], TOTAL_C = ['n_c', 'n2', 'n2i'];

// Where each field of the correct reading comes from: a column, or the sum of two (events + non-events).
function expected(head, cells) {
  const L = head.map(h => String(h).trim().toLowerCase()), M = mainImport(head.join(',') + '\n' + cells.join(',')), mi = M.idx;
  const first = names => L.findIndex(h => names.includes(h)), has = n => L.includes(n), at = n => L.indexOf(n);
  const src = { name: mi[0] >= 0 ? mi[0] : 0, events_t: mi[1] >= 0 ? mi[1] : 1, n_t: mi[2] >= 0 ? mi[2] : 2, events_c: mi[3] >= 0 ? mi[3] : 3, n_c: mi[4] >= 0 ? mi[4] : 4 };
  const why = [], check = [];
  const fix = (cls, f, to) => { if (JSON.stringify(src[f]) !== JSON.stringify(to)) { why.push(cls); src[f] = to; } };
  const refuse = cls => { if (M.rows.length) why.push(cls); return { rows: [], noted: 0, why, main: M }; };

  // name: a column called "trial" is the study label; main looked only for study / name / author and read column 0
  if (mi[0] < 0 && has('trial')) fix('name: main does not know "trial" and read column 0', 'name', at('trial'));
  const CELLS = ['ai', 'bi', 'ci', 'di'].every(has);
  if (CELLS) {
    // metafor's cells (escalc: ai, bi = treatment events, non-events; ci, di = control): main read bi as the control
    // events, place 2 / 4 or a total as N, and could take events_t / events_c by its substring rule
    fix('events_t: in a file of metafor\'s cells events T is ai; main read another column', 'events_t', at('ai'));
    fix('n_t: in a file of metafor\'s cells N T is ai + bi; main read another column', 'n_t', [at('ai'), at('bi')]);
    fix('events_c: in a file of metafor\'s cells events C is ci; main read bi or another column', 'events_c', at('ci'));
    fix('n_c: in a file of metafor\'s cells N C is ci + di; main read another column', 'n_c', [at('ci'), at('di')]);
    // totals also given: each row's events + non-events must equal them
    if (first(TOTAL_T) >= 0) check.push([first(TOTAL_T), src.n_t]);
    if (first(TOTAL_C) >= 0) check.push([first(TOTAL_C), src.n_c]);
  } else {
    // the column of each field this header names (the importer's own names first), and metafor's ai, n1i, ci, n2i
    const pick = (...ls) => { for (const l of ls) { const i = first(l); if (i >= 0) return i; } return -1; };
    const layout = !has('bi') && ['ai', 'n1i', 'ci', 'n2i'].every(has);
    const nm = { events_t: pick(['events_t', 'ai']), n_t: pick(['n_t', 'n1'], ['n1i']), events_c: pick(['events_c', 'bi'], layout ? ['ci'] : []), n_c: pick(['n_c', 'n2'], ['n2i']) };
    const mine = Object.values(nm).filter(j => j >= 0), K = { events_t: 1, n_t: 2, events_c: 3, n_c: 4 };
    for (const f of FIELDS.slice(1)) {
      const m = mi[K[f]], place = K[f];
      let to = nm[f];
      // a field the header does not name is read as main read it, unless main's column is one that another field is
      // named by (its substring rule took events_t / events_c), or notes / patients for a total
      if (to < 0) to = m >= 0 && !mine.includes(m) && !(f.startsWith('n_') && /^(notes|patients)$/.test(L[m])) ? m : place;
      if (to === src[f]) continue;
      if (m >= 0) fix(`${f}: main's substring rule took "${L[m]}"`, f, to);
      else fix(f === 'events_c' ? 'events_c: main does not know "ci" (metafor\'s ai, n1i, ci, n2i) and read place 3' : `${f}: main does not know "${L[to]}" and read place ${place}`, f, to);
    }
  }
  // each count as main read it; a cell main had no number for (it put 0) or a negative one leaves the row out
  const used = [...new Set(FIELDS.slice(1).flatMap(f => [].concat(src[f])))];
  if (!used.every(j => mainCell(cells[j]))) return refuse('row: main read a blank, NA or text count as 0, or a negative count');
  const v = j => [].concat(j).reduce((s, x) => s + mainCell(cells[x]).value, 0);
  if (used.some(j => mainCell(cells[j]).notation)) why.push(NOTATION);
  // a total given beside metafor's cells is checked when main could read it as a count
  const checked = check.filter(([t]) => mainCell(cells[t]));
  if (checked.some(([t, sum]) => v(t) !== v(sum))) return refuse('row: in metafor\'s cells, events + non-events differ from the total given');
  const row = { name: String(cells[src.name] ?? '').trim().replace(/"/g, ''), events_t: v(src.events_t), n_t: v(src.n_t), events_c: v(src.events_c), n_c: v(src.n_c) };
  const kept = row.n_t > 0 || row.n_c > 0, noted = kept ? [...used, ...checked.map(c => c[0])].filter(j => mainCell(cells[j]).noted).length : 0;
  return { rows: kept ? [row] : [], noted, why, main: M };
}
const same = (a, b) => a.length === b.length && a.every((r, i) => FIELDS.every(f => r[f] === b[i][f]));

const rng = seed => { let s = seed; return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648; };
const CASE = [h => h, h => h.toUpperCase(), h => h[0].toUpperCase() + h.slice(1)];
// cells that are not plain counts: main read some as a number (+10, 10.0 and " 10 " as 10; 12.5 as 12, 1e1 as 1, 0x10
// as 16, 10abc as 10, 0.2-0.9 as 0; 1e1, 1.0e1 and .5e1, whole numbers in another notation, as 1, 1 and none) and had
// none for others (blank, NA, text) or a negative one (-5)
const NOT_COUNT = ['0.2-0.9', 'see text', '12.5', 'NA', '', '+10', ' 10 ', '10.0', '1e1', '1.0e1', '.5e1', '0x10', '10abc', '-5'];
// whole-number cells; in a file of metafor's cells the totals agree with events + non-events
function counts(head, val) {
  const L = head.map(h => h.toLowerCase()), c = head.map((_, j) => String(val(j)));
  if (['ai', 'bi', 'ci', 'di'].every(x => L.includes(x))) {
    const g = x => +c[L.indexOf(x)];
    L.forEach((h, j) => { if (TOTAL_T.includes(h)) c[j] = String(g('ai') + g('bi')); if (TOTAL_C.includes(h)) c[j] = String(g('ci') + g('di')); });
  }
  return c;
}

// Every header of five different names from NAMES in every order (1,395,360), with whole-number cells; `sample6` seeded
// six-name headers with each name in a random case (CI, Ci, ci), some cells that are not counts (a range, text, a
// decimal, NA, blank, +10, 1e1, 0x10, 10abc, a negative count) and some totals that disagree with metafor's cells; and `sampleCi` six-name headers that always
// have a CI column holding a range such as 0.2-0.9. importer(text) -> {rows}. Returns the files it read differently
// from the oracle and, by rule, how often each of main's misreads occurred.
export function checkImporter(importer, { sample6 = 50000, sampleCi = 20000, seed = 7 } = {}) {
  let n = 0, equal = 0; const bad = [], classes = new Map();
  const one = (head, cells) => {
    n++;
    const text = head.join(',') + '\n' + cells.join(','), E = expected(head, cells), P = importer(text), pr = (P && P.rows) || [];
    if (!same(pr, E.rows)) { bad.length < 50 && bad.push(`${text.replace('\n', ' | ')}: read ${JSON.stringify(pr)}, expected ${JSON.stringify(E.rows)} (${E.why.join('; ') || 'as main'})`); return; }
    // every cell read as main read it but not as it says is named to the user
    const nn = P && Array.isArray(P.noted) ? P.noted.length : -1;
    if (nn !== E.noted) { bad.length < 50 && bad.push(`${text.replace('\n', ' | ')}: named ${nn} cell(s) read as main read them, expected ${E.noted}`); return; }
    if (!E.why.length) { equal++; return; }
    for (const cls of E.why) { const c = classes.get(cls) || { count: 0, example: text }; c.count++; classes.set(cls, c); }
  };
  const rec = (pre, used) => {
    if (pre.length === 5) return one(pre.slice(), counts(pre, j => 3 + 7 * j));
    for (let i = 0; i < NAMES.length; i++) if (!used[i]) { used[i] = 1; pre.push(NAMES[i]); rec(pre, used); pre.pop(); used[i] = 0; }
  };
  rec([], []);
  const rnd = rng(seed);
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const draw = (k, must) => { const pool = NAMES.filter(x => x !== must), h = must ? [must] : []; while (h.length < k) h.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]); return shuffle(h); };
  for (let q = 0; q < sample6; q++) {
    const h = draw(6), cells = counts(h, j => 3 + 7 * j).map(c => rnd() < 0.1 ? NOT_COUNT[Math.floor(rnd() * NOT_COUNT.length)] : rnd() < 0.05 ? String(+c + 1) : c);
    one(h.map(x => CASE[Math.floor(rnd() * 3)](x)), cells);
  }
  for (let q = 0; q < sampleCi; q++) {
    const h = draw(6, 'ci'), cells = counts(h, j => 3 + 7 * j).map((c, j) => h[j] === 'ci' ? '0.2-0.9' : c);
    one(h.map(x => x === 'ci' ? ['CI', 'Ci', 'ci'][q % 3] : x), cells);
  }
  return { n, equal, bad, classes };
}

// Rows are independent (review of #906/#926, round 4): for random files, removing, reordering or adding rows, malformed
// or not, never changes how any other row is read. Each file has a study column naming its rows R1..Rk; every row is
// either read (its five values) or left out. importer(text) -> {rows, skipped}. Returns the files where a row was read
// differently in two versions of the file.
export function checkRowIndependence(importer, { files = 3000, seed = 11 } = {}) {
  const rnd = rng(seed), bad = [];
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const read = (head, rows) => {
    const P = importer([head.join(','), ...rows.map(r => r.join(','))].join('\n')), out = new Map();
    for (const r of (P && P.rows) || []) out.set(r.name, FIELDS.slice(1).map(f => r[f]).join('/'));
    return out;
  };
  for (let q = 0; q < files && bad.length < 20; q++) {
    const k = 5 + Math.floor(rnd() * 3), pool = NAMES.filter(x => x !== 'study'), head = ['study'];
    while (head.length < k) head.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
    shuffle(head);
    const H = head.map(x => CASE[Math.floor(rnd() * 3)](x)), label = h => ['study', 'trial', 'name'].includes(h);
    const make = i => counts(head, () => 1 + Math.floor(rnd() * 200)).map((c, j) => label(head[j]) ? 'R' + i : rnd() < 0.15 ? NOT_COUNT[Math.floor(rnd() * NOT_COUNT.length)] : c);
    const rows = Array.from({ length: 2 + Math.floor(rnd() * 4) }, (_, i) => make(i + 1));
    const all = read(H, rows);
    const versions = [rows.slice().reverse(), shuffle(rows.slice()).slice(0, 1 + Math.floor(rnd() * rows.length)), [...rows, make(99), make(98)], ...rows.map(r => [r])];
    for (const v of versions) {
      const got = read(H, v);
      for (const r of v) {
        const name = r[head.findIndex(label)];
        if (name === 'R99' || name === 'R98') continue;
        if (all.get(name) !== got.get(name)) { bad.push(`${H.join(',')} | ${rows.map(r => r.join(',')).join(' | ')}: ${name} read ${all.get(name) ?? 'not at all'} in the file, ${got.get(name) ?? 'not at all'} with rows ${v.map(r => r[head.findIndex(label)]).join(',')}`); break; }
      }
    }
  }
  return { bad };
}

// main's misreads, one rule each in `expected` (with why). A rewritten importer may differ from main only by these,
// and the property must see each of them (so none of the rules is dead).
export const MAIN_MISREADS = [
  NOTATION,
  'events_c: in a file of metafor\'s cells events C is ci; main read bi or another column',
  'events_c: main does not know "ci" (metafor\'s ai, n1i, ci, n2i) and read place 3',
  'events_t: in a file of metafor\'s cells events T is ai; main read another column',
  'events_t: main\'s substring rule took "events_c"',
  'n_c: in a file of metafor\'s cells N C is ci + di; main read another column',
  'n_c: main does not know "n2i" and read place 4',
  'n_c: main\'s substring rule took "events_c"',
  'n_t: in a file of metafor\'s cells N T is ai + bi; main read another column',
  'n_t: main does not know "n1i" and read place 2',
  'n_t: main\'s substring rule took "events_c"',
  'n_t: main\'s substring rule took "events_t"',
  'n_t: main\'s substring rule took "notes"',
  'n_t: main\'s substring rule took "patients"',
  'name: main does not know "trial" and read column 0',
  'row: in metafor\'s cells, events + non-events differ from the total given',
  'row: main read a blank, NA or text count as 0, or a negative count',
];
