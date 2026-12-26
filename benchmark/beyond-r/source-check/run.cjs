/* Typed numbers against the abstract they came from: shared/source-check.js and a plain text search (Ctrl+F).
 *   node fetch.cjs abstracts.json; node run.cjs abstracts.json */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const C = require('../../../shared/source-check.js');
const abs = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), VERBOSE = process.argv[3];
const N = String.raw`(\d*[.\u00b7]?\d+)`, SEP = String.raw`[^0-9.\u00b7]{1,12}`;
// What a careful person would copy, found with patterns of their own (not with the tool's reader).
const RATIO = new RegExp(String.raw`(?:HR|OR|RR|aHR|aOR|hazard ratio|odds ratio|risk ratio|relative risk)[^0-9.]{1,30}${N}[^0-9.]{1,12}95 ?% ?(?:CI|confidence interval)[^0-9.]{0,8}${N}${SEP}${N}(?![\d.%\u00b7])`, 'gid');
// A printed minus sign means the match is a difference, not a ratio, and the pattern lost its sign: those are left out.
const COUNT = /(?<![\d.,\u00b7/])(\d{1,3}(?:,\d{3})+|\d+) (?:of|out of) (?:the )?(\d{1,3}(?:,\d{3})+|\d+)(?![\d.,\u00b7]\d|\d| ?%)/g;
const clean = s => { let t = s.replace(/\u00b7/g, '.').replace(/,/g, ''); if (t[0] === '.') t = '0' + t; return t; };
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function mistype(t, r) { // one slip, forwards
  for (let n = 0; n < 50; n++) {
    const at = [...t].map((c, i) => /\d/.test(c) ? i : -1).filter(i => i >= 0), i = at[Math.floor(r() * at.length)], k = Math.floor(r() * 4); let u;
    if (k === 0) u = t.slice(0, i) + Math.floor(r() * 10) + t.slice(i + 1); else if (k === 1) u = /\d/.test(t[i + 1] || '') ? t.slice(0, i) + t[i + 1] + t[i] + t.slice(i + 2) : t;
    else if (k === 2) u = t.slice(0, i) + t[i] + t.slice(i); else u = at.length > 1 ? t.slice(0, i) + t.slice(i + 1) : t;
    if (Number(u) !== Number(t) && isFinite(Number(u)) && /\d$/.test(u) && !/^0\d/.test(u)) return u;
  }
  return null;
}
const ctrlF = (typed, text) => text.includes(typed);
const res = {}, used = [];
for (const doi of Object.keys(abs).sort()) {
  const text = abs[doi][1], h = crypto.createHash('sha256').update(doi).digest(), half = h[0] % 2 ? 'test' : 'dev', r = rng(h.readUInt32LE(1)), jobs = [];
  let m; RATIO.lastIndex = 0; if ((m = RATIO.exec(text)) && ![1, 2, 3].some(i => /(^|[\s(\[,;])[-\u2013\u2212]$/.test(text.slice(0, m.indices[i][0]))) && Number(clean(m[2])) <= Number(clean(m[1])) && Number(clean(m[1])) <= Number(clean(m[3]))) jobs.push(['ratio', ['est', 'lo', 'hi'], m.slice(1, 4)]);
  COUNT.lastIndex = 0; if ((m = COUNT.exec(text)) && Number(clean(m[1])) <= Number(clean(m[2]))) jobs.push(['count', ['ev1', 'n1'], m.slice(1, 3)]);
  if (jobs.length) used.push(doi);
  for (const [fam, roles, raw] of jobs) {
    const cells = roles.map((role, i) => ({ role, column: role, typed: clean(raw[i]) })), o = (res[half] || (res[half] = {}))[fam] || (res[half][fam] = { abstracts: 0, numbers: 0, rightOk: 0, rightThere: 0, rightCtrlF: 0, wrong: 0, wrongFlagged: 0, wrongNotOk: 0, wrongCtrlFMissing: 0, wrongNamed: 0, wrongNamedElse: 0 });
    o.abstracts++; const v = C.check(cells, text);
    cells.forEach((c, i) => {
      o.numbers++; const good = C.ok(v[i].verdict); if (good) o.rightOk++; else if (VERBOSE === half) console.log(fam, half, doi, cells.map(x => x.typed).join(' '), '|', c.typed, v[i].verdict, '|', text.slice(Math.max(0, m && m.index - 20), m ? m.index + 120 : 0));
      if (good || v[i].verdict === 'alone') o.rightThere++; if (ctrlF(c.typed, text)) o.rightCtrlF++;
      const bad = mistype(c.typed, r); if (bad === null) return; const w = C.check(cells.map((x, j) => j === i ? { ...x, typed: bad } : x), text)[i];
      o.wrong++; if (!C.ok(w.verdict)) o.wrongNotOk++; else if (VERBOSE === half + '-wrong') console.log(fam, doi, c.typed, '->', bad, w.verdict, w.sentence.slice(0, 200)); if (!C.ok(w.verdict) && w.verdict !== 'alone') o.wrongFlagged++; if (!ctrlF(bad, text)) o.wrongCtrlFMissing++;
      if (w.verdict === 'near') { if (Math.abs(w.other - Number(c.typed)) < 1e-9) o.wrongNamed++; else o.wrongNamedElse++; }
    });
  }
}
for (const h of Object.keys(res)) for (const f of Object.keys(res[h])) { const o = res[h][f], p = (a, b) => +(100 * a / b).toFixed(1); o.pct = { rightOk: p(o.rightOk, o.numbers), rightCtrlF: p(o.rightCtrlF, o.numbers), wrongCaught: p(o.wrongNotOk, o.wrong), wrongCaughtCtrlF: p(o.wrongCtrlFMissing, o.wrong), wrongNamed: p(o.wrongNamed, o.wrong), wrongNamedElse: p(o.wrongNamedElse, o.wrong) }; }
if (!VERBOSE) { fs.writeFileSync(path.join(__dirname, 'results.json'), JSON.stringify({ abstractsUsed: used.length, ...res }, null, 1) + '\n'); if (process.env.WRITE_DOIS) fs.writeFileSync(path.join(__dirname, 'dois.txt'), used.join('\n') + '\n'); console.log(JSON.stringify(res, null, 1)); }
