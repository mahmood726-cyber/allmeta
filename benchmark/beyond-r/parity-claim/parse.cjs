/* Reads verdicts and comparison rows. Pure; tested in tests/parse.test.cjs. */
const HELP = /\bn\/n\b|MATCH\s+or\s+MISMATCH|or MISMATCH\./;
// agree | amber (agrees on what it compared, but part was not checked) | disagree | not-run | no-verdict
function classify(text) {
  if (/cannot run in this browser/i.test(String(text || ""))) return "not-run";
  const lines = String(text || "").split(/\r?\n/).map(l => l.trim()).filter(l => !HELP.test(l)), t = lines.join("\n");   // trimmed: text on a hidden tab keeps the indentation of the source
  if (!t.trim()) return "no-verdict";
  let m;
  if ((m = /(\d+)\/(\d+) live R quantities passed/.exec(t))) return m[1] === m[2] && +m[2] > 0 && !/FAIL/.test(t) ? "agree" : "disagree";
  if (/\bMISMATCH\b|✗ Divergence|DISCREPANCIES|^Mismatch$/m.test(t)) return "disagree";
  if ((m = /\bMATCH (\d+)\/(\d+)/.exec(t))) return m[1] !== m[2] || +m[2] === 0 ? "disagree" : /NOT CHECKED|PARTIAL|partial/.test(t) ? "amber" : "agree";
  if (/✓ Concordant with metafor|^ALL MATCH$|^PASS: |^M(?:atch|ATCH)$|^All PASS$|Compared DL arithmetic agrees within tolerance/m.test(t)) return /are not checked|Not this page's model/.test(t) ? "amber" : "agree";
  if (/Comparison incomplete or mismatched|^Incomplete: /im.test(t)) return "amber";
  if ((m = /^(\d+)\/(\d+) (?:checks )?(PASS|MATCH)/m.exec(t))) return m[1] !== m[2] || +m[2] === 0 ? "disagree" : /NOT CHECKED|skipped|Not compared like with like/.test(t) ? "amber" : "agree";
  if (/NOT CHECKED|NOT CHECKABLE/.test(t)) return "not-run";                  // no MATCH line above: nothing was compared
  if (/cannot run in this browser|was not run|could not (?:run|complete)|did not (run|complete)|WebR failed|WebR error|Validation refused|Nothing to check|Load error|^Error|^Failed$|Unavailable|No data available|^R stopped|no MATCH|discarded|Run the analysis first/im.test(t)) return "not-run";
  return "no-verdict";
}
const NUM = "(-?(?:\\d+\\.?\\d*(?:[eE][-+]?\\d+)?|Inf)|NA|NaN)";
const num = s => s === undefined || s === null ? null : /^(NA|NaN|null)$/.test(s) ? null : /^-?Inf(inity)?$/.test(s) ? (s[0] === "-" ? -Infinity : Infinity) : Number.isNaN(Number(s)) ? null : Number(s);
const mk = (label, page, r, diff, tol, pass) => ({ label: label.trim(), page: num(page), r: num(r), diff: num(diff), tol: num(tol), pass });
const REST = "(?:.*?\\|?diff[a-z]*\\|?\\s*=?\\s*" + NUM + ")?(?:.*?tol[a-z]*\\s*=?\\s*" + NUM + ")?";
const LINE = new RegExp("^(.*?)\\s*page\\s*=?\\s*" + NUM + "\\s+R\\s*=?\\s*" + NUM + REST), SWAP = new RegExp("^(.*?)\\s+R\\s*=?\\s*" + NUM + "\\s+page\\s*=?\\s*" + NUM + REST);
function fromStdout(out) {
  const rows = []; let head = null;
  for (const l of String(out || "").split(/\r?\n/)) {
    if (/^\s*quantity\s+/.test(l) && /page/.test(l)) { head = l.trim().replace(/\|/g, "").split(/\s+/); continue; }
    let m = LINE.exec(l);
    if (!m && (m = SWAP.exec(l))) m = [m[0], m[1], m[3], m[2], m[4], m[5]];      // some scripts print R first
    if (m) {
      const a = num(m[2]), b = num(m[3]);
      rows.push(mk(m[1], m[2], m[3], m[4] !== undefined ? m[4] : a !== null && b !== null ? String(a === b ? 0 : Math.abs(a - b)) : undefined, m[5], !/MISMATCH|DIFFERS|FAIL|\bNO\b|FALSE/.test(l)));
      continue;
    }
    if (!head) continue;
    const tok = l.trim().split(/\s+/);
    if (!/^(ok|status|pass|match|verdict|same)$/i.test(head[head.length - 1]) && /^(ok|TRUE|FALSE|MISMATCH|DIFFERS?|NO)$/i.test(tok[tok.length - 1])) head = [...head, "ok"];   // status column printed without a heading
    const cols = head.length - 1;
    if (tok.length < cols + 1) { if (!l.trim()) head = null; continue; }
    const v = tok.slice(-cols), pick = (...n) => { for (const x of n) { const i = head.indexOf(x) - 1; if (i >= 0) return v[i]; } return undefined; };
    if (num(v[0]) === null && v[0] !== "NA") { head = null; continue; }
    rows.push(mk(tok.slice(0, -cols).join(" "), pick("page", "page_value"), pick("R", "r", "R_value"), pick("abs_diff", "diff", "difference", "absdiff"), pick("tol", "tolerance"), /^(TRUE|ok|yes)$/i.test(v[cols - 1])));
  }
  return rows;
}
// rows of the shared validation widget: Quantity, App, Live R, Difference, Tolerance, PASS/FAIL
const fromTable = cells => cells.filter(c => c.length === 6).map(c => mk(c[0], c[1], c[2], c[3], c[4], c[5].startsWith("PASS")));
// any other results table: columns are found by name (page/JS/app, R, difference, tolerance); a table without both a page and an R column is not a comparison
function fromGrid({ head, rows }) {
  const h = head.map(x => x.trim().toLowerCase()), at = re => h.findIndex(x => re.test(x));
  const pg = at(/^(js|app|page|in-page|allmeta|nma pro|browser|this app)\b/), r = at(/^(r|webr|live r|metafor|netmeta)\b/), d = at(/diff|δ|delta/), t = at(/^tol/);
  if (pg < 0 || r < 0) return [];
  const clean = x => x === undefined ? undefined : x.trim().replace(/[−–]/g, "-").replace(/[,%]/g, "");
  return rows.filter(c => c.length === head.length && !/not compared/i.test(c.join(" "))).map(c => { const m = mk(c[0], clean(c[pg]), clean(c[r]), clean(c[d]), clean(c[t]), !/✗|FAIL|MISMATCH|DIFF\b|\bNO\b/.test(c.slice(1).join(" "))); if (m.diff !== null) m.diff = Math.abs(m.diff); return m; });
}
// rows of a green verdict that do not hold up when the difference is compared with the stated tolerance again
const recheck = (state, rows) => state !== "agree" && state !== "amber" ? [] : rows.filter(r => !r.pass || (r.diff !== null && r.tol !== null && r.diff > r.tol));
// the tolerance a row was judged by: printed in the row, else given in the script line for that quantity, else the script's stated default
function toleranceOf(row, script) {
  if (Number.isFinite(row.tol)) return row.tol;
  const N = "(\\d+(?:\\.\\d+)?(?:[eE]-?\\d+)?)";
  const line = script.split("\n").find(l => l.includes('("' + row.label + '"'));
  let m = line && new RegExp(",\\s*(?:tol\\s*=\\s*)?" + N + "\\s*\\)\\s*(?:#.*)?$").exec(line);
  if (m && Number(m[1]) < 0.1) return Number(m[1]);
  if (line === undefined && !row.label) return null;
  m = new RegExp("\\bTOL\\s*<-\\s*" + N).exec(script) || new RegExp("function\\([^)]*\\btol\\s*=\\s*" + N).exec(script) || new RegExp("^\\s*tol\\s*<-\\s*" + N, "m").exec(script);
  return m ? Number(m[1]) : null;
}
module.exports = { toleranceOf, classify, fromStdout, fromTable, fromGrid, recheck };
