/* Pure helpers for the sensitivity test of the in-page R check. Tested in tests/plant.test.cjs. */

// Marks every character of JavaScript source that is code (not string, comment, template text or regular expression).
function codeMask(src) {
  const mask = new Uint8Array(src.length), n = src.length;
  let i = 0, prev = "";                                                  // prev = last significant character, to tell a regex from a division
  const depth = [];                                                       // brace depth of each open ${ }
  const template = () => { while (i < n) { if (src[i] === "\\") i += 2; else if (src[i] === "`") { i++; return; } else if (src[i] === "$" && src[i + 1] === "{") { i += 2; depth.push(0); return; } else i++; } };
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === "/" && d === "/") { while (i < n && src[i] !== "\n") i++; continue; }
    if (c === "/" && d === "*") { const e = src.indexOf("*/", i + 2); i = e < 0 ? n : e + 2; continue; }
    if (c === "'" || c === '"') { i++; while (i < n && src[i] !== c) i += src[i] === "\\" ? 2 : 1; i++; prev = "s"; continue; }
    if (c === "`") { i++; template(); prev = "s"; continue; }
    if (c === "/" && (/[(,=:[!&|?{};+\-*%<>~^]/.test(prev) || prev === "" || /\b(return|typeof|case|in|of)\s*$/.test(src.slice(Math.max(0, i - 10), i)))) {
      let cls = false; i++;
      while (i < n && (cls || src[i] !== "/") && src[i] !== "\n") { if (src[i] === "\\") i++; else if (src[i] === "[") cls = true; else if (src[i] === "]") cls = false; i++; }
      i++; while (/[a-z]/.test(src[i] || "")) i++; prev = "s"; continue;
    }
    if (depth.length) { if (c === "{") depth[depth.length - 1]++; else if (c === "}") { if (depth[depth.length - 1] === 0) { depth.pop(); i++; template(); prev = "s"; continue; } depth[depth.length - 1]--; } }
    if (!depth.length) mask[i] = 1;                                       // code inside ${ } builds display text, so it is left alone
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return mask;
}
const SWAP = { "*": "/", "/": "*", "+": "-", "-": "+" };
// Every single-token change that plausibly turns a right number into a wrong one. ranges = executed [start, end) character ranges.
function sites(src, ranges) {
  const mask = codeMask(src), out = [], inRange = p => !ranges || ranges.some(([a, b]) => p >= a && p < b);
  const re = /Math\.(sqrt|log|exp)\(|(?<![\w$.])\d+\.\d+(?![\w.])|[*/+-]/g;
  for (let m; (m = re.exec(src));) {
    const p = m.index, t = m[0]; if (!mask[p] || !inRange(p)) continue;
    if (t.startsWith("Math.")) { out.push({ pos: p, from: t, to: { sqrt: "Math.cbrt(", log: "Math.log1p(", exp: "Math.expm1(" }[m[1]], op: "function" }); continue; }
    if (/\d/.test(t)) { if (Number(t) !== 0) out.push({ pos: p, from: t, to: String(Number((Number(t) * 1.01).toPrecision(15))), op: "constant" }); continue; }
    const a = src[p - 1] || "", b = src[p + 1] || "";
    if (/[*/+\-=]/.test(b) || /[*/+\-eE]/.test(a)) continue;              // **, ++, +=, comments, 1e-6
    const l = src.slice(Math.max(0, p - 40), p).trimEnd(), r = src.slice(p + 1, p + 41).trimStart();
    if (!/[\w$)\]]$/.test(l) || /\b(return|case|typeof)$/.test(l) || !/^[\w$(.[]/.test(r)) continue;   // binary, with a value on both sides (strings excluded)
    out.push({ pos: p, from: t, to: SWAP[t], op: "arithmetic" });
  }
  return out;
}
const apply = (src, m) => src.slice(0, m.pos) + m.to + src.slice(m.pos + m.from.length);

// Replace the one literal in an R script that carries this page value. null when it is missing or appears more than once.
function plantInScript(script, value, planted) {
  const hits = [];
  for (const m of script.matchAll(/(?<![\w.])-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?(?![\w.])/g)) {
    const x = Number(m[0]);
    if (x === value || (value !== 0 && Math.abs(x - value) <= 1e-9 * Math.abs(value) && !Number.isInteger(value))) hits.push(m);
  }
  if (hits.length !== 1) return null;
  return script.slice(0, hits[0].index) + String(planted) + script.slice(hits[0].index + hits[0][0].length);
}
const { toleranceOf } = require("../parity-claim/parse.cjs");
const judge = state => state === "disagree" ? "caught" : state === "agree" || state === "amber" ? "missed" : "blocked";
const BROKEN = /\b(NaN|undefined|null|-?Infinity)\b|∞/g, NUMS = /-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi;
// noisy = positions of numbers that differ between two untouched loads (clocks, build stamps)
function compareDisplay(before, after, noisy) {
  const bad = t => (t.match(BROKEN) || []).length; if (bad(after) > bad(before)) return { kind: "visibly-broken", changed: 0, maxRel: null };
  const a = before.match(NUMS) || [], b = after.match(NUMS) || [];
  if (a.length !== b.length) return { kind: "layout-changed", changed: Math.abs(a.length - b.length), maxRel: null };
  let changed = 0, maxRel = 0;
  a.forEach((x, i) => { if (noisy.has(i) || Number(x) === Number(b[i])) return; changed++; maxRel = Math.max(maxRel, Math.abs(Number(b[i]) - Number(x)) / Math.max(1e-12, Math.abs(Number(x)))); });
  return { kind: changed ? "silent-wrong" : "unchanged", changed, maxRel };
}
const noisyPositions = (t1, t2) => { const a = t1.match(NUMS) || [], b = t2.match(NUMS) || []; return new Set(a.map((x, i) => x === b[i] ? -1 : i).filter(i => i >= 0)); };
function wilson(x, n) {
  if (!n) return [null, null];
  const z = 1.959963984540054, p = x / n, d = 1 + z * z / n, c = p + z * z / (2 * n), h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [Math.max(0, (c - h) / d), Math.min(1, (c + h) / d)];
}
// seeded generator so a run can be repeated exactly
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
module.exports = { codeMask, sites, apply, plantInScript, toleranceOf, judge, compareDisplay, noisyPositions, wilson, rng, hash };
