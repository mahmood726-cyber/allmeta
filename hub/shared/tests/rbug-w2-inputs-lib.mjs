// Shared helpers for the rbug-w2-inputs-*.spec.mjs files (R-package bug bench, input-variant round).
// Each helper rewrites a page's own example text the way a user's spreadsheet export might
// (rows reversed, unicode minus, decimal commas, NA cells, percent signs) and classifies what the page does:
//   same  the numbers on the page are unchanged
//   bag   the same numbers, in a different order
//   msg   the page shows a new line that names the problem (refusal, warning, or rows set aside)
//   SILENT different numbers and no message: the fault class these files guard against
export const CFG = {
  'nma': { ta: 'f-data', run: 'btn-run', lab: 0, trt: [1, 2] },
  'nma-inconsistency': { ta: 'src', run: 'btn-run', trt: [0, 1] },
  'nma-global-inconsistency': { ta: 'src', run: 'btn-run', trt: [0, 1] },
  'poth': { ta: 'data', run: 'btn-run', lab: 1 },
  'cross-network': { ta: 'src', run: 'btn-run' },
  'cross-design': { ta: 'src', run: 'btn-run', lab: 0 },
  'multi-outcome-nma': { ta: 'src', run: 'btn-run', lab: 0, trt: [1, 2], ref: 'f-ref' },
  'nma-meta-reg': { ta: 'src', run: 'btn-run', lab: 0, trt: [1, 2] },
  'component-nma': { ta: 'src', run: 'btn-run' },
  'multiplicative-nma': { ta: 'data', run: 'btn-run', trt: [0, 1] },
  'transported-nma': { ta: 'f-contrasts', run: 'btn-run', pre: 'btn-example', trt: [1, 2] },
  'heterogeneity': { ta: 'f-data', run: 'btn-run', lab: 0 },
  'forest-plot': { ta: 'f-data', lab: 0 },
  'meta-regression': { ta: 'f-data', run: 'btn-run', lab: 0 },
  'pubbias-tests': { ta: 'src', run: 'btn-run' },
  'funnel-plot': { ta: 'f-data', lab: 0 },
  'pet-peese': { ta: 'src', run: 'btn-run' },
  'limit-ma': { ta: 'src', run: 'btn-run', lab: 2 },
  'influence': { ta: 'src', run: 'btn-run', lab: 2 },
  'cumulative-subgroup': { ta: 'f-data', pre: 'btn-example', lab: 0 },
  'gosh': { ta: 'src', run: 'btn-run', lab: 2 },
  'proportion-ma': { ta: 'src', run: 'btn-run', lab: 2 },
  'correlation-ma': { ta: 'f-data', lab: 0 },
  'mh-peto': { ta: 'src', run: 'btn-run', lab: 0 },
  'rare-events-glmm': { ta: 'src', run: 'btn-run', lab: 0 },
  'prediction-interval-ma': { ta: 'f-data', run: 'btn-run', sel: { 'f-method': 'HTS' }, lab: 0, hdr: 1 },
  'multilevel-ma': { ta: 'src', run: 'btn-run', lab: 3 },
};
const NUM = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;
const delimOf = (l) => (l.includes('|') ? '|' : l.includes(',') ? ',' : l.includes('\t') ? '\t' : ' ');
const isData = (l) => l.trim() && !l.trim().startsWith('#');
const cellsOf = (l, d) => (d === ' ' ? l.trim().split(/\s+/) : l.split(d).map((c) => c.trim()));
function mapCells(text, fn, newDelim) {
  return text.split('\n').map((l, li) => {
    if (!isData(l)) return l;
    const d = delimOf(l);
    return cellsOf(l, d).map((c, ci) => fn(c, ci, li, NUM.test(c))).join(newDelim || (d === ' ' ? ' ' : d + ' '));
  }).join('\n');
}
function first(text, pick, change) {
  let done = false;
  return mapCells(text, (c, ci, li, n) => (!done && n && pick(c, ci, li) ? ((done = true), change(c)) : c));
}
export const VARIANTS = {
  reverse: (t) => {
    const L = t.split('\n');
    const idx = L.map((l, i) => i).filter((i) => isData(L[i]));
    if (idx.length && !L[idx[0]].split(/[,|\t ]+/).some((c) => NUM.test(c.trim()))) idx.shift(); // keep a heading line first
    const out = L.slice();
    idx.forEach((i, k) => { out[i] = L[idx[idx.length - 1 - k]]; });
    return out.join('\n');
  },
  uminus: (t) => mapCells(t, (c, ci, li, n) => (n ? c.replace(/^-/, '\u2212') : c)),
  deccomma: (t) => mapCells(t, (c, ci, li, n) => (n ? c.replace('.', ',') : c), '; '),
  nacell: (t) => first(t, (c, ci, li) => ci > 0 && li > 1 && /\./.test(c), () => 'NA'),
  pct: (t) => first(t, (c) => /\./.test(c), (c) => c + '%'),
};
// Rename the treatments (sorted) to names full of characters that R formulas, regular expressions
// and joined keys trip over. Only the names change, so every number must stay the same.
export const SPECIAL_NAMES = ['A+x', 'B:x', 'C-x', 'D.x', 'E|x', 'F/x', 'G_x', 'H (x)', 'I*x', 'J[1]$^x', 'K\\x', 'L?x'];
export function renameTreatments(text, cols, names = SPECIAL_NAMES) {
  const rows = (fn) => text.split('\n').map((l) => {
    if (!isData(l)) return l;
    const d = delimOf(l);
    return fn(cellsOf(l, d)).join(d === ' ' ? ' ' : d + ' ');
  }).join('\n');
  const seen = new Set();
  rows((c) => { cols.forEach((i) => c[i] !== undefined && seen.add(c[i])); return c; });
  const map = Object.fromEntries([...seen].sort().map((x, i) => [x, names[i] ?? x]));
  return rows((c) => { cols.forEach((i) => { if (c[i] !== undefined) c[i] = map[c[i]]; }); return c; });
}
export const tokens = (s) => s.match(/[-\u2212]?\d+\.\d+/g) || [];
const MSG = /not a number|ignored|expected|not computed|nothing was calculated|refused|not calculated|left out|enter a connected|need study|bad effect|blocked|non-numeric|decimal|\bline \d|\brow \d|exclud|invalid|set aside|skipp|could not|cannot|must |warning|unread|not read|check /i;

// Load a page, optionally rewrite its example text, run it and return its visible text.
export async function snap(page, name, transform, ref = null, wait = 700) {
  const c = CFG[name];
  await page.goto(`/${name}/index.html`, { waitUntil: 'load' });
  await page.waitForTimeout(200);
  if (c.pre) { await page.click('#' + c.pre); await page.waitForTimeout(150); }
  for (const [k, v] of Object.entries(c.sel || {})) await page.selectOption('#' + k, v);
  const base = await page.inputValue('#' + c.ta);
  if (transform) await page.fill('#' + c.ta, transform(base));
  // The reference box names a treatment: when the treatments are renamed, name the same one.
  if (ref) await page.fill('#' + c.ref, ref);
  if (c.run) await page.click('#' + c.run);
  await page.waitForTimeout(wait);
  return page.evaluate(() => document.body.innerText);
}
export function classify(baseText, text) {
  const T0 = tokens(baseText), T = tokens(text);
  if (T.join() === T0.join()) return { kind: 'same' };
  const sorted = (a) => a.slice().sort().join('|');
  if (sorted(T) === sorted(T0)) return { kind: 'bag' };
  const seen = new Set(baseText.split('\n').map((s) => s.trim()));
  const added = text.split('\n').map((s) => s.trim()).filter((s) => s && !seen.has(s));
  const msg = added.find((s) => MSG.test(s));
  return msg ? { kind: 'msg', msg } : { kind: 'SILENT', added: added.slice(0, 3) };
}
