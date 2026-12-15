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

// The header names the property runs over, and what each means (this table is the test's own, not the importer's).
export const NAMED = ['study', 'trial', 'name', 'ai', 'bi', 'ci', 'di', 'n1', 'n2', 'n1i', 'n2i', 'events_t', 'n_t', 'events_c', 'n_c'];
export const UNKNOWN = ['x', 'notes', 'patients', 'year'];
const NAMES = [...NAMED, ...UNKNOWN];
// Names main did not read; when a field is named twice, a name main read comes first.
const NEW = ['n1i', 'ci', 'n2i'];
function meaning(h, head) {
  if (h === 'study' || h === 'name') return 'L1';
  if (h === 'trial') return 'L2';
  if (h === 'events_t' || h === 'ai') return 'ET';
  if (['n_t', 'n1', 'n1i'].includes(h)) return 'NT';
  if (h === 'events_c' || h === 'ci') return 'EC';
  if (['n_c', 'n2', 'n2i'].includes(h)) return 'NC';
  // metafor's 2x2 cells: bi = treatment non-events, di = control non-events; without a ci column bi is the
  // control events, as main read it
  if (h === 'bi') return head.includes('ci') ? 'BT' : 'EC';
  if (h === 'di') return 'DC';
  return '';
}
// What a correct reading gives: each field from the column named for it, a total from events + non-events when the
// file gives those instead, any other field by its place (study 0, events T 1, N T 2, events C 3, N C 4) as main.
export function truth(head, cells) {
  const m = head.map(h => meaning(h, head)),
    at = k => { const o = m.findIndex((x, j) => x === k && !NEW.includes(head[j])); return o >= 0 ? o : m.indexOf(k); },
    v = k => parseInt(cells[k]);
  const L = at('L1') >= 0 ? at('L1') : at('L2') >= 0 ? at('L2') : 0;
  const et = at('ET') >= 0 ? v(at('ET')) : v(1), ec = at('EC') >= 0 ? v(at('EC')) : v(3);
  const nt = at('NT') >= 0 ? v(at('NT')) : at('ET') >= 0 && at('BT') >= 0 ? et + v(at('BT')) : v(2);
  const nc = at('NC') >= 0 ? v(at('NC')) : at('EC') >= 0 && at('DC') >= 0 ? ec + v(at('DC')) : v(4);
  return { name: cells[L], events_t: et, n_t: nt, events_c: ec, n_c: nc };
}
const FIELDS = ['name', 'events_t', 'n_t', 'events_c', 'n_c'];
const same = (a, b) => !!a && !!b && FIELDS.every(f => a[f] === b[f]);

// Why main read a header wrongly (one class per field), or null if the difference is not one of main's misreads.
function misread(f, k, head, mi) {
  if (f === 'name') return mi[0] < 0 && head.includes('trial') ? 'name: main does not know "trial" and read column 0' : null;
  if (mi[k] < 0) {
    const want = { events_t: [], n_t: ['n1i'], events_c: ['ci'], n_c: ['n2i'] }[f].find(x => head.includes(x) && meaning(x, head));
    if (want) return `${f}: main does not know "${want}" and read place ${k}`;
    return f === 'n_t' && head.includes('ci') && head.includes('bi') ? 'n_t: main read place 2 where the file gives ai + bi'
      : f === 'n_c' && head.includes('di') ? 'n_c: main read place 4 where the file gives events + di' : null;
  }
  if (head[mi[k]] === 'bi' && head.includes('ci')) return `${f}: main read bi (non-events T in a file with ci) as events C`;
  return meaning(head[mi[k]], head) === { events_t: 'ET', n_t: 'NT', events_c: 'EC', n_c: 'NC' }[f] ? null
    : `${f}: main's substring rule took "${head[mi[k]]}"`;
}

// Every header of five different names from NAMES in every order (1,395,360), and `sample6` seeded six-name headers.
// importer(text) -> {rows} for the PR. Returns the headers it read wrongly and, for each header it reads differently
// from main, why main was wrong.
export function checkImporter(importer, { sample6 = 50000, seed = 7 } = {}) {
  let n = 0, equal = 0; const bad = [], classes = new Map();
  const one = head => {
    n++;
    const cells = head.map((_, j) => String(3 + 7 * j)), text = head.join(',') + '\n' + cells.join(',');
    const M = mainImport(text), P = importer(text), T = truth(head, cells), pr = P && P.rows && P.rows[0];
    if (!same(pr, T)) { bad.length < 50 && bad.push(`${head.join(',')}: read ${JSON.stringify(pr)}, expected ${JSON.stringify(T)}`); return; }
    if (same(M.rows[0], pr)) { equal++; return; }
    FIELDS.forEach((f, k) => {
      if (M.rows[0][f] === T[f]) return;
      const cls = misread(f, k, head, M.idx);
      if (!cls) { bad.length < 50 && bad.push(`${head.join(',')}: differs from main in ${f}, which main read right`); return; }
      const c = classes.get(cls) || { count: 0, example: head.join(',') }; c.count++; classes.set(cls, c);
    });
  };
  const rec = (pre, used) => {
    if (pre.length === 5) return one(pre.slice());
    for (let i = 0; i < NAMES.length; i++) if (!used[i]) { used[i] = 1; pre.push(NAMES[i]); rec(pre, used); pre.pop(); used[i] = 0; }
  };
  rec([], []);
  let s = seed; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let q = 0; q < sample6; q++) { const pool = [...NAMES], h = []; for (let j = 0; j < 6; j++) h.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]); one(h); }
  return { n, equal, bad, classes };
}

// The headers main read wrongly, by class, with the number of headers (five names, all orders) in each. A rewritten
// importer may differ from main only in these, and must read them as `truth` does.
export const MAIN_MISREADS = [
  'events_c: main does not know "ci" and read place 3',
  'events_c: main read bi (non-events T in a file with ci) as events C',
  'events_t: main\'s substring rule took "events_c"',
  'n_c: main does not know "n2i" and read place 4',
  'n_c: main read place 4 where the file gives events + di',
  'n_c: main\'s substring rule took "events_c"',
  'n_t: main does not know "n1i" and read place 2',
  'n_t: main read place 2 where the file gives ai + bi',
  'n_t: main\'s substring rule took "events_c"',
  'n_t: main\'s substring rule took "events_t"',
  'n_t: main\'s substring rule took "notes"',
  'n_t: main\'s substring rule took "patients"',
  'name: main does not know "trial" and read column 0',
];
