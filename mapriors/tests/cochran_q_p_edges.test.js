// node mapriors/tests/cochran_q_p_edges.test.js [page]
// [B6] review round 2 (independent Codex review of PR #759):
//  E1-E6  edge inputs to the banner's p-value (df = Infinity, NaN, 0, negative, 1e300; x = NaN) return at once with
//         NaN, never hang. Each call runs in a child Node process with an EXTERNAL 10 s timeout, so a hang fails the
//         test instead of freezing it (an elapsed-time check after a synchronous call could never see a hang).
//  E7     the banner's colour is decided by R's p on both sides of R's own 0.10 and 0.01 thresholds (green above 0.10,
//         yellow between, red below 0.01), for df = 1, 4, 20, using the grid of tests/cochran_q_p.json.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), { spawnSync } = require('child_process');
const page = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));
const R = JSON.parse(fs.readFileSync(path.join(__dirname, 'cochran_q_p.json'), 'utf8'));
let pass = 0, fail = 0;
const ok = (name, cond, info) => { if (cond) pass++; else fail++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + info)); };

// ---- E1-E6: each edge call in a child process with an external timeout
const child = (expr) => {
  const code = `const fs=require('fs'),vm=require('vm');const P=new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>'':(k==='then'?undefined:P),apply:()=>P,set:()=>true});
const sb={document:{getElementById:()=>P,querySelector:()=>P,querySelectorAll:()=>[],createElement:()=>P,createElementNS:()=>P,addEventListener(){},body:P,documentElement:P,head:P},
localStorage:{getItem(){return null},setItem(){},removeItem(){}},setTimeout:()=>0,clearTimeout(){},requestAnimationFrame:()=>0,alert(){},console,Math,JSON,Date,parseInt,parseFloat,isFinite,isNaN,Array,Object,Number,String,Boolean,Infinity,NaN,undefined,Proxy,Symbol,Promise,Error,Map,Set,URL,Event:function(){}};
sb.window=sb;sb.globalThis=sb;sb.navigator={userAgent:'node'};sb.location={href:''};vm.createContext(sb);
for(const m of fs.readFileSync(${JSON.stringify(page)},'utf8').matchAll(/<script\\b([^>]*)>([\\s\\S]*?)<\\/script\\s*>/gi)){if(/\\bsrc\\s*=/i.test(m[1]))continue;try{vm.runInContext(m[2].replace(/^(renderHeader|autoLoadDemo)\\(\\);[ \\t]*\\r?$/gm,'//$&'),sb);}catch(e){}}
const up=typeof sb.chi2Upper==='function'?(x,d)=>vm.runInContext('chi2Upper('+x+','+d+')',sb):(x,d)=>vm.runInContext('1-chi2CDF('+x+','+d+')',sb);
process.stdout.write(JSON.stringify(String(${expr})));`;
  const r = spawnSync(process.execPath, ['-e', code], { encoding: 'utf8', timeout: 10000 });
  return r.error ? { hung: true, why: r.error.code } : { hung: false, out: r.stdout, err: r.stderr.slice(0, 200) };
};
for (const [n, x, d] of [['E1', 1, 'Infinity'], ['E2', 1, 'NaN'], ['E3', 1, 0], ['E4', 1, -2], ['E5', 1, 1e300], ['E6', 'NaN', 3]]) {
  const r = child(`up(${x}, ${d})`);
  ok(`${n} p-value(x=${x}, df=${d}) returns within 10 s and is NaN`, !r.hung && r.out === '"NaN"', JSON.stringify(r));
}

// ---- E7: banner colour vs R's p at the thresholds
const els = new Map();
const el = id => { if (!els.has(id)) els.set(id, { id, value: '', textContent: '', innerHTML: '', className: '', style: {} }); return els.get(id); };
const stub = new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => '' : (k === 'then' ? undefined : stub), apply: () => stub, set: () => true });
const sb = { document: { getElementById: el, querySelector: () => stub, querySelectorAll: () => [], createElement: () => stub, createElementNS: () => stub, addEventListener() {}, body: stub, documentElement: stub, head: stub },
  localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} }, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0, alert() {},
  console, Math, JSON, Date, parseInt, parseFloat, isFinite, isNaN, Array, Object, Number, String, Boolean, Infinity, NaN, undefined, Proxy, Symbol, Promise, Error, Map, Set, URL, Event: function () {} };
sb.window = sb; sb.globalThis = sb; sb.navigator = { userAgent: 'node' }; sb.location = { href: '' };
vm.createContext(sb);
const initErrors = [];
for (const m of fs.readFileSync(page, 'utf8').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
  if (/\bsrc\s*=/i.test(m[1])) continue;
  try { vm.runInContext(m[2].replace(/^(renderHeader|autoLoadDemo)\(\);[ \t]*\r?$/gm, '//$&'), sb); } catch (e) { initErrors.push(String(e && e.message || e).slice(0, 120)); }
}
// Initialisation must have defined what this test drives. Script blocks that need a real DOM may throw in the stub;
// they are listed, and a regression that removes the p-value or the banner fails here instead of being swallowed.
for (const fn of ['chi2Upper', 'chi2CDF', 'runAutoConflictDetection'])
  ok('E0 page initialised: ' + fn + ' is defined', vm.runInContext('typeof ' + fn, sb) === 'function', 'script errors: ' + JSON.stringify(initErrors));
if (initErrors.length) console.log('note: ' + initErrors.length + ' script block(s) threw in the DOM stub: ' + JSON.stringify(initErrors));
const want = p => p >= 0.10 ? 'green' : p >= 0.01 ? 'yellow' : 'red';
const bannerClass = (Q, k) => {
  vm.runInContext('studies = ' + JSON.stringify(Array.from({ length: k }, (_, i) => ({ trial: 'S' + i }))) + '; mapResult = { type: "binary", Q: ' + Q + ', k: ' + k
    + ', yi: ' + JSON.stringify(Array(k).fill(0)) + ', vi: ' + JSON.stringify(Array(k).fill(0.1)) + ', map_mu: 0, map_se: 0.5 }; runAutoConflictDetection();', sb);
  return el('pdcAutoBanner').className;
};
let bad = [], n = 0;
for (const c of R.cases.filter(c => [1, 4, 20].includes(c.df))) {
  // the points just either side of R's threshold (Q x (1 -+ 1e-6)); the point exactly on it is a rounding tie
  const r10 = Math.abs(c.p - 0.10) / 0.10, r01 = Math.abs(c.p - 0.01) / 0.01;
  const near = (r10 < 1e-4 && r10 > 1e-9) || (r01 < 1e-4 && r01 > 1e-9);
  if (!near) continue;
  n++;
  const cls = bannerClass(c.Q, c.df + 1), w = want(c.p);
  if (!cls.includes(w)) bad.push(`Q=${c.Q} df=${c.df} R p=${c.p} want ${w}, banner "${cls}"`);
}
ok(`E7 banner colour follows R's p on both sides of 0.10 and 0.01 (${n} threshold points, df 1, 4, 20)`, n >= 12 && bad.length === 0, bad.slice(0, 4).join('; ') || ('only ' + n + ' points'));
console.log(pass + '/' + (pass + fail) + ' passed');
process.exit(fail ? 1 : 0);
