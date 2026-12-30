// rmst-ma/tests/rmst_ipd.test.cjs -- node --test rmst-ma/tests/rmst_ipd.test.cjs
// Per-study RMST from IPD (rmst-ma/rmst-ipd.js) against the independent base-R reference
// fixtures/rmst_ipd_reference.R (survRM2::rmst2 method, KM/Greenwood, log-rank, Cox Efron), tolerance 1e-8,
// and the "From IPD" panel end to end in Chromium (fills Studies; pooled REML vs metafor::rma).
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const APP = path.resolve(__dirname, "..");
const FIX = path.join(__dirname, "fixtures");
const REF = JSON.parse(fs.readFileSync(path.join(FIX, "rmst_ipd_reference.json"), "utf8"));
const CSV = fs.readFileSync(path.join(FIX, "rmst_ipd_data.csv"), "utf8");
const TOL = 1e-8;

function loadEngine() {
  const p = path.join(APP, "rmst-ipd.js");
  assert.ok(fs.existsSync(p), "rmst-ma/rmst-ipd.js (per-study RMST from IPD) does not exist");
  return require(p);
}
function rowsOf(study) {
  return CSV.trim().split(/\r?\n/).slice(1).map(l => l.split(",")).filter(f => f[0] === study)
    .map(f => ({ arm: Number(f[1]), time: Number(f[2]), status: Number(f[3]) }));
}
function close(got, want, what) {
  if (want === null) { assert.ok(!Number.isFinite(got), what + ": expected non-finite, got " + got); return 0; }
  const d = Math.abs(got - want);
  assert.ok(d <= TOL * Math.max(1, Math.abs(want)), `${what}: JS ${got} vs R ${want} (|diff| ${d})`);
  return d;
}

test("per-study RMST, ratio, KM, log-rank and Cox (Efron) match the base-R reference to 1e-8", () => {
  const E = loadEngine();
  let maxd = 0;
  for (const c of REF.cases) {
    const r = rowsOf(c.study);
    const o = E.rmst2(r.map(x => x.arm), r.map(x => x.time), r.map(x => x.status), c.tau);
    const k = `${c.study} tau=${c.tau}`;
    const pairs = [
      [o.tauMax, c.tauMax, "tauMax"],
      [o.arm1.rmst, c.arm1.rmst, "rmst1"], [o.arm1.se, c.arm1.se, "se1"], [o.arm0.rmst, c.arm0.rmst, "rmst0"], [o.arm0.se, c.arm0.se, "se0"],
      [o.arm1.survTau, c.arm1.survTau, "S1(tau)"], [o.arm1.seSurvTau, c.arm1.seSurvTau, "Greenwood se S1"],
      [o.arm0.survTau, c.arm0.survTau, "S0(tau)"], [o.arm0.seSurvTau, c.arm0.seSurvTau, "Greenwood se S0"],
      [o.diff.est, c.diff.est, "diff"], [o.diff.se, c.diff.se, "diff se"], [o.diff.lo, c.diff.lo, "diff lo"], [o.diff.hi, c.diff.hi, "diff hi"], [o.diff.p, c.diff.p, "diff p"],
      [o.ratio.est, c.ratio.est, "ratio"], [o.ratio.lo, c.ratio.lo, "ratio lo"], [o.ratio.hi, c.ratio.hi, "ratio hi"], [o.ratio.p, c.ratio.p, "ratio p"],
      [o.logrank.chisq, c.logrank.chisq, "logrank chisq"],
      [o.cox.logHR, c.cox.coef, "cox coef"], [o.cox.se, c.cox.se, "cox se"], [o.cox.loglik0, c.cox.loglik0, "loglik0"], [o.cox.loglik, c.cox.loglik, "loglik"]];
    assert.ok(o.cox.ok, k + ": Cox fit refused");
    for (const [g, w, n] of pairs) maxd = Math.max(maxd, close(g, w, k + " " + n));
  }
  console.log(`# ${REF.cases.length} cases, max |JS - R| = ${maxd.toExponential(2)}`);
});

test("tau beyond the KM support of an arm is refused (survRM2 rule), Cox with no events in an arm is refused", () => {
  const E = loadEngine();
  const r = rowsOf(REF.refuseTau.study);
  assert.throws(() => E.rmst2(r.map(x => x.arm), r.map(x => x.time), r.map(x => x.status), REF.refuseTau.tau), /beyond/);
  assert.doesNotThrow(() => E.rmst2(r.map(x => x.arm), r.map(x => x.time), r.map(x => x.status), REF.refuseTau.tauMax));
  const o = E.rmst2([0, 0, 0, 1, 1, 1], [1, 2, 5, 3, 4, 6], [1, 1, 0, 0, 0, 0], 5);
  assert.strictEqual(o.cox.ok, false); assert.match(o.cox.reason, /no events in arm 1/);
  assert.ok(Number.isFinite(o.diff.est));
});

test("parser: one subject per line; bad lines are named, not dropped silently", () => {
  const E = loadEngine();
  const rej = [];
  const s = E.parseIpd("study,arm,time,status\nA,0,1,1\nA,1,2,0\nA,2,3,1\nA,1,x,1\nA,1,4,0.5\nB,0,1,1", rej);
  assert.deepStrictEqual(s.map(x => [x.label, x.time.length]), [["A", 2], ["B", 1]]);
  assert.deepStrictEqual(rej.filter(x => !x.header).map(x => x.line), [4, 5, 6]);
  const res = E.analyse("B,0,1,1\nB,0,2,0", 1);
  assert.match(res.studies[0].error, /both arm/);
});

test("parser: a first row with missing values (A,0,NA,NA) is data, excluded and named with its line number", () => {
  const E = loadEngine();
  const rej = [];
  const s = E.parseIpd("A,0,NA,NA\nA,0,1,1\nA,1,2,0\nA,1,.,1\nA,0,3,", rej);
  assert.deepStrictEqual(s.map(x => [x.label, x.time.length]), [["A", 2]]);
  assert.strictEqual(rej.filter(x => x.header).length, 0, "A,0,NA,NA must not be taken as a header");
  assert.deepStrictEqual(rej.map(x => x.line), [1, 4, 5]);
  assert.match(rej[0].reason, /missing time, status/);
  assert.match(rej[1].reason, /missing time/);
  assert.match(rej[2].reason, /missing status/);
  for (const first of ["A,0,,", "A,0,.,.", "A,NA,5,1", "A,0,N/A,1"]) {
    const r2 = []; E.parseIpd(first + "\nA,1,2,0", r2);
    assert.deepStrictEqual(r2.map(x => [x.line, !!x.header]), [[1, false]], first + " must be excluded data, not a header");
  }
  const res = E.analyse("A,0,NA,NA\nA,0,1,1\nA,1,2,0", 1);
  assert.deepStrictEqual(res.counts, { used: 2, notUsed: 1, header: 0 });
});

test("parser: a true header is still recognised; a header-like row mixing numbers and text is flagged ambiguous", () => {
  const E = loadEngine();
  for (const h of ["study,arm,time,status", "Study;Arm;Time;Status", "trial\tgroup\tmonths\tdeath", "study,treat,time,event,extra", "study arm time status"]) {
    const r = []; const s = E.parseIpd(h + "\nA,0,1,1\nA,1,2,0", r);
    assert.deepStrictEqual(r.map(x => [x.line, !!x.header, !!x.ambiguous]), [[1, true, false]], h);
    assert.strictEqual(s[0].time.length, 2);
  }
  const r = []; E.parseIpd("A,arm,5,1\nA,0,1,1", r);
  assert.deepStrictEqual(r.map(x => [x.line, !!x.header, !!x.ambiguous]), [[1, true, true]]);
  assert.match(r[0].reason, /if it was a data row/);
  const r3 = []; E.parseIpd("A,0,1,1\nstudy,arm,time,status\nA,1,2,0", r3);
  assert.deepStrictEqual(r3.map(x => [x.line, !!x.header]), [[2, false]], "a header after data is a named bad row");
});

test("no events: Wald and log-rank p-values are undefined (NaN with a reason), never 2; SE-0 study kept out of Studies", () => {
  const E = loadEngine();
  assert.ok(Number.isNaN(E.pnormUpper(NaN)), "pnormUpper(NaN) must be NaN");
  const o = E.rmst2([0, 0, 1, 1], [1, 2, 3, 4], [0, 0, 0, 0], 1);
  for (const [v, n] of [[o.diff.p, "diff p"], [o.ratio.p, "ratio p"], [o.logrank.p, "logrank p"]]) {
    assert.ok(!(v <= 1 && v >= 0) && !(v > 1), n + " must be undefined (NaN/null) with no events, got " + v);
  }
  assert.match(String(o.diff.reason), /SE is 0/);
  assert.match(String(o.logrank.reason), /no events/);
  const res = E.analyse("A,0,1,0\nA,0,2,0\nA,1,3,0\nA,1,4,0\nB,0,1,1\nB,0,3,0\nB,1,2,1\nB,1,4,0", 1.5);
  const rows = E.toStudyRows(res, 1.5).split("\n").filter(l => !l.startsWith("#"));
  assert.deepStrictEqual(rows.map(l => l.split(",")[0]), ["B"], "A (SE 0) must not be written as a pooled row");
  assert.match(E.toStudyRows(res, 1.5), /# not included at tau = 1.5: A \(SE is 0/);
});

test("toStudyRows: refused studies named in comments; all refused leaves no data rows", () => {
  const E = loadEngine();
  const ipd = "A,0,1,1\nA,0,3,0\nA,1,2,1\nA,1,4,0\nB,0,1,1\nB,0,9,0\nB,1,2,1\nB,1,8,0";
  const part = E.toStudyRows(E.analyse(ipd, 5), 5);
  assert.deepStrictEqual(part.split("\n").filter(l => !l.startsWith("#")).map(l => l.split(",")[0]), ["B"]);
  assert.match(part, /# not included at tau = 5: A \(tau = 5 is beyond/);
  const none = E.toStudyRows(E.analyse(ipd, 99), 99);
  assert.deepStrictEqual(none.split("\n").filter(l => !l.startsWith("#")), []);
  assert.match(none, /nothing to pool/);
  assert.ok(E.isIpdRows(none) && E.isIpdRows(part) && !E.isIpdRows("A, 1, 0.5"));
});

test("From IPD panel fills Studies and the pooled REML result equals metafor::rma on the R fixture", async (t) => {
  let chromium;
  try { ({ chromium } = require("playwright")); } catch (e) { t.skip("playwright not installed"); return; }
  const http = require("http");
  const root = path.resolve(APP, "..");
  const srv = http.createServer((req, res) => {
    const f = path.join(root, decodeURIComponent(req.url.split("?")[0]));
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    const ext = path.extname(f);
    res.writeHead(200, { "Content-Type": ext === ".js" ? "text/javascript" : ext === ".html" ? "text/html" : "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise(r => srv.listen(0, r));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const errs = []; page.on("pageerror", e => errs.push(String(e)));
    await page.goto(`http://127.0.0.1:${srv.address().port}/rmst-ma/index.html`);
    const before = await page.evaluate(() => window._almLastRMST());
    const ipd = CSV.trim().split(/\r?\n/).filter(l => /^(study|POOL-)/.test(l)).join("\n");
    await page.evaluate(() => { document.getElementById("ipd-panel").open = true; });
    await page.fill("#ipd-data", ipd);
    await page.fill("#ipd-tau", "12");
    await page.click("#ipd-run");
    const o = await page.evaluate(() => window._almLastRMST());
    assert.strictEqual(o.k, 4);
    const want = REF.cases.filter(c => /^POOL-/.test(c.study));
    o.studies.forEach((s, i) => { close(s.diff, want[i].diff.est, "filled diff " + s.label); close(s.se, want[i].diff.se, "filled se " + s.label); });
    console.log("# pooled |page - metafor|: " + ["mu", "se", "ciLo", "ciHi", "tau2"].map(k => k + " " + Math.abs(o[k] - REF.pooled[k]).toExponential(1)).join(", "));
    for (const k of ["mu", "se", "ciLo", "ciHi", "tau2"]) assert.ok(Math.abs(o[k] - REF.pooled[k]) < 1e-5, `pooled ${k}: page ${o[k]} vs metafor ${REF.pooled[k]}`);
    assert.ok(before && before.k === 6, "example analysis was shown before");
    const txt = await page.textContent("#ipd-out");
    assert.match(txt, /POOL-1/); assert.match(txt, /Cox HR/);
    // editing tau or the IPD withdraws the per-study table until the panel is run again
    await page.fill("#ipd-tau", "11");
    assert.strictEqual(await page.evaluate(() => window.__almRmstIpdLast()), null, "edited tau withdraws the result");
    assert.doesNotMatch(await page.textContent("#ipd-out"), /POOL-1|Cox HR/);
    await page.fill("#ipd-tau", "12"); await page.click("#ipd-run");
    await page.fill("#ipd-data", ipd + "\nPOOL-1,0,5,1");
    assert.strictEqual(await page.evaluate(() => window.__almRmstIpdLast()), null, "edited IPD withdraws the result");
    assert.doesNotMatch(await page.textContent("#ipd-out"), /POOL-1|Cox HR/);
    await page.fill("#ipd-data", ipd);
    await page.fill("#ipd-tau", "99");
    await page.click("#ipd-run");
    assert.match(await page.textContent("#ipd-out"), /Not analysed at τ = 99/);
    // all refused at the new tau: the tau-12 differences written earlier must not stay in Studies and be pooled
    const box99 = await page.inputValue("#f-data");
    assert.doesNotMatch(box99, /^POOL-/m, "Studies still holds the tau = 12 rows after every study was refused at tau = 99");
    assert.match(box99, /tau = 99/);
    assert.strictEqual(await page.evaluate(() => window._almLastRMST()), null, "main pooling must not run on the old tau's rows");
    assert.match(await page.textContent("#ipd-studies-note"), /No study could be analysed at τ = 99.*removed/);
    // an unreadable tau must not leave the tau-12 rows there either
    await page.fill("#ipd-tau", "12"); await page.click("#ipd-run");
    await page.fill("#ipd-tau", ""); await page.click("#ipd-run");
    assert.strictEqual(await page.inputValue("#f-data"), "");
    // partial refusal: only the studies valid at the new tau stay; the refused one is named
    await page.fill("#ipd-tau", "12"); await page.click("#ipd-run");
    const ipdPart = ipd + "\nSHORT,0,1,1\nSHORT,0,3,0\nSHORT,1,2,1\nSHORT,1,4,0";
    await page.fill("#ipd-data", ipdPart); await page.click("#ipd-run");
    const boxP = await page.inputValue("#f-data");
    assert.deepStrictEqual(boxP.split("\n").filter(l => !l.startsWith("#")).map(l => l.split(",")[0]), ["POOL-1", "POOL-2", "POOL-3", "POOL-4"]);
    assert.match(boxP, /# not included at tau = 12: SHORT/);
    assert.strictEqual((await page.evaluate(() => window._almLastRMST())).k, 4);
    assert.match(await page.textContent("#ipd-out"), /SHORT: tau = 12 is beyond/);
    // the panel never removes Studies data it did not write
    await page.fill("#f-data", "X, 1, 0.5\nY, 2, 0.5");
    await page.fill("#ipd-tau", "99"); await page.click("#ipd-run");
    assert.strictEqual(await page.inputValue("#f-data"), "X, 1, 0.5\nY, 2, 0.5");
    assert.match(await page.textContent("#ipd-studies-note"), /Studies was not changed/);
    await page.fill("#ipd-data", "A,0,NA,NA\nA,0,1,1\nA,0,3,0\nA,1,2,1\nA,1,4,0");
    await page.fill("#ipd-tau", "2");
    await page.click("#ipd-run");
    assert.match(await page.textContent("#ipd-counts"), /4 subject row\(s\) used; 1 row\(s\) not used/);
    assert.match(await page.textContent("#ipd-rejected"), /line 1 \(A,0,NA,NA\): missing time, status/);
    await page.fill("#ipd-data", "A,arm,5,1\nA,0,1,1\nA,0,3,0\nA,1,2,1\nA,1,4,0");
    await page.click("#ipd-run");
    assert.match(await page.textContent(".ipd-header"), /Line 1 read as column names.*if it was a data row/);
    assert.deepStrictEqual(errs, []);
  } finally { await browser.close(); srv.close(); }
});
