/* AlmBundle: a reproducibility bundle for Analyse my data, and a checker for it.
 * One store-only .zip: data as pasted, settings, a timestamped log, results.json, the R script, an optional self-contained
 * report, README.txt and MANIFEST.json (SHA-256 of every other file, tool version and build). verify() recomputes the hashes and
 * re-runs the analysis from the bundled data with the engine on this page, then compares the numbers.
 * What a passing check means: the files are internally consistent and this code reproduces the stored numbers from the stored
 * data. It does not prove who made the bundle (hashes are not signatures) and says nothing about whether the data are right. */
(function (global) {
  "use strict";
  var enc = new TextEncoder(), dec = new TextDecoder("utf-8");
  var TOL = 1e-9;
  function bytes(x) { return typeof x === "string" ? enc.encode(x) : x; }
  var T = null; function table() { if (T) return T; T = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; T[n] = c >>> 0; } return T; }
  function crc32(b) { var t = table(), x = 0xffffffff; for (var i = 0; i < b.length; i++) x = t[(x ^ b[i]) & 255] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; }
  function sha256(b) {
    var c = global.crypto || (typeof require !== "undefined" ? require("node:crypto").webcrypto : null);
    if (!c || !c.subtle) return Promise.reject(new Error("SHA-256 needs a secure context (HTTPS or localhost)."));
    return c.subtle.digest("SHA-256", bytes(b)).then(function (d) { return Array.prototype.map.call(new Uint8Array(d), function (v) { return v.toString(16).padStart(2, "0"); }).join(""); });
  }
  // ---- store-only zip (fixed 1980-01-01 time so equal inputs give equal bytes) ----
  function zipStore(files) {
    var names = Object.keys(files), parts = [], cd = [], off = 0, total = 0;
    function u16(v) { return [v & 255, (v >> 8) & 255]; } function u32(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
    names.forEach(function (name) {
      var data = bytes(files[name]), nm = enc.encode(name), crc = crc32(data);
      if (/[\\]|^\/|\.\./.test(name)) throw new Error("Unsafe file name in bundle: " + name);
      var lh = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(data.length), u32(data.length), u16(nm.length), u16(0));
      parts.push(new Uint8Array(lh), nm, data);
      cd.push(new Uint8Array([].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(data.length), u32(data.length), u16(nm.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(off))), nm);
      off += lh.length + nm.length + data.length;
    });
    var cdLen = 0; cd.forEach(function (p) { cdLen += p.length; });
    var end = new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(names.length), u16(names.length), u32(cdLen), u32(off), u16(0)));
    parts = parts.concat(cd, [end]); parts.forEach(function (p) { total += p.length; });
    var out = new Uint8Array(total), o = 0; parts.forEach(function (p) { out.set(p, o); o += p.length; }); return out;
  }
  function u16(b, o) { return b[o] | (b[o + 1] << 8); } function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  function zipRead(b) {
    var eo = -1; for (var i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(b, i) === 0x06054b50) { eo = i; break; }
    if (eo < 0) throw new Error("Not a zip file.");
    var n = u16(b, eo + 10), off = u32(b, eo + 16), out = {};
    for (var e = 0; e < n; e++) {
      if (u32(b, off) !== 0x02014b50) throw new Error("The zip directory is damaged.");
      var method = u16(b, off + 10), crc = u32(b, off + 16), cs = u32(b, off + 20), nl = u16(b, off + 28), xl = u16(b, off + 30), cl = u16(b, off + 32), lh = u32(b, off + 42), name = dec.decode(b.subarray(off + 46, off + 46 + nl));
      if (method !== 0) throw new Error("This zip is compressed; bundles from this page are stored without compression.");
      if (u32(b, lh) !== 0x04034b50) throw new Error("The zip is damaged.");
      var start = lh + 30 + u16(b, lh + 26) + u16(b, lh + 28), data = b.slice(start, start + cs);
      if (crc32(data) !== crc) throw new Error("Zip checksum failed for " + name + ".");
      out[name] = data; off += 46 + nl + xl + cl;
    }
    return out;
  }
  // ---- build ----
  var NUMS = ["k", "mu", "se", "tau2", "I2", "Q"];
  function summary(an) { var o = {}; NUMS.forEach(function (k) { o[k] = an[k]; }); o.method = an.method; o.knha = an.knha; o.shown = an.shown; return o; }
  function build(ctx) { // ctx: {text, measure, an, script, report?, methods?, buildInfo, when (ISO string), pageVersion?}
    var log = [ctx.when + "  analysis run: " + ctx.an.k + " studies, measure " + (ctx.measure || "default") + ", " + ctx.an.method + (ctx.an.knha ? " + Hartung-Knapp" : "")];
    log.push(ctx.when + "  bundle written by Ahmadmeta " + (ctx.buildInfo && ctx.buildInfo.version) + " (build " + (ctx.buildInfo && ctx.buildInfo.shortSha) + ")");
    var files = {
      "data.txt": ctx.text,
      "settings.json": JSON.stringify({ page: "analyse-my-data", measure: ctx.measure || null, method: ctx.an.method, knha: ctx.an.knha, knhaFloor: !!ctx.an.knha, tolerance: TOL }, null, 2),
      "log.txt": log.join("\n") + "\n",
      "results.json": JSON.stringify(summary(ctx.an), null, 2),
      "analysis.R": ctx.script
    };
    if (ctx.report) files["report.html"] = ctx.report;
    if (ctx.methods) files["methods.txt"] = ctx.methods;
    files["README.txt"] = "Reproducibility bundle written by Ahmadmeta (Analyse my data).\nTo check it: open Analyse my data and choose this file under \"Check a reproducibility bundle\". The check recomputes every SHA-256 in MANIFEST.json and re-runs the analysis from data.txt.\nA passing check shows the files are unchanged since they were written and that the engine reproduces results.json from data.txt. Hashes are not signatures: they do not show who wrote the bundle, and nothing here shows the data are correct.\nanalysis.R reproduces the analysis in R (metafor).\n";
    var names = Object.keys(files);
    return Promise.all(names.map(function (n) { return sha256(files[n]); })).then(function (hs) {
      var m = { format: "allmeta-repro-bundle-1", tool: ctx.buildInfo || null, written: ctx.when, files: {} };
      names.forEach(function (n, i) { m.files[n] = { sha256: hs[i], bytes: bytes(files[n]).length }; });
      files["MANIFEST.json"] = JSON.stringify(m, null, 2);
      return zipStore(files);
    });
  }
  // ---- verify ----
  function verify(zipBytes, env) { // env: {AlmAnalyse, AlmMaCore?}
    var A = env.AlmAnalyse, res = { ok: false, hashProblems: [], numberProblems: [], lines: [] }, files;
    try { files = zipRead(zipBytes); } catch (e) { res.lines.push("Could not read the bundle: " + e.message); return Promise.resolve(res); }
    if (!files["MANIFEST.json"]) { res.lines.push("No MANIFEST.json: this is not a reproducibility bundle."); return Promise.resolve(res); }
    var man; try { man = JSON.parse(dec.decode(files["MANIFEST.json"])); } catch (e) { res.lines.push("MANIFEST.json cannot be read."); return Promise.resolve(res); }
    if (man.format !== "allmeta-repro-bundle-1") { res.lines.push("Unknown bundle format: " + man.format); return Promise.resolve(res); }
    var listed = Object.keys(man.files || {}), present = Object.keys(files).filter(function (n) { return n !== "MANIFEST.json"; });
    present.forEach(function (n) { if (!man.files[n]) res.hashProblems.push("File not in the manifest: " + n); });
    return Promise.all(listed.map(function (n) { return files[n] ? sha256(files[n]).then(function (h) { if (h !== man.files[n].sha256) res.hashProblems.push("Changed since written: " + n); }) : (res.hashProblems.push("Missing file: " + n), null); })).then(function () {
      res.lines.push(listed.length + " files listed; " + (res.hashProblems.length ? res.hashProblems.length + " hash problem(s)." : "all SHA-256 hashes match."));
      if (!files["data.txt"] || !files["results.json"] || !files["settings.json"]) { res.lines.push("data.txt, settings.json or results.json is missing, so the analysis cannot be re-run."); return res; }
      var st = JSON.parse(dec.decode(files["settings.json"])), stored = JSON.parse(dec.decode(files["results.json"]));
      var t = A.parseTable(dec.decode(files["data.txt"])), d = A.detect(t);
      if (!d.type || ["dta", "network", "dose-response"].indexOf(d.type) >= 0) { res.lines.push("The bundled data is not a pooled data type this page analyses (" + d.type + ")."); res.numberProblems.push("data type"); return res; }
      var fx = A.toEffects(t, d, { measure: st.measure || undefined }), an;
      try { an = A.analyse(fx, { method: st.method, knha: st.knha, knhaFloor: st.knhaFloor === true /* bundles saved before the floor do not name it */ }); } catch (e) { res.numberProblems.push("analysis failed: " + e.message); res.lines.push("Re-running failed: " + e.message); return res; }
      NUMS.forEach(function (k) { var a = an[k], b = stored[k]; if (!(Math.abs(a - b) <= TOL * Math.max(1, Math.abs(b)))) res.numberProblems.push(k + ": stored " + b + ", recomputed " + a); });
      res.lines.push(res.numberProblems.length ? "Re-running the analysis from data.txt gives different numbers: " + res.numberProblems.join("; ") : "Re-running the analysis from data.txt reproduces " + NUMS.length + " stored numbers (k, pooled estimate, SE, tau-squared, I-squared, Q) to 1e-9.");
      res.written = man.written; res.tool = man.tool; res.ok = !res.hashProblems.length && !res.numberProblems.length; return res;
    });
  }
  var api = { build: build, verify: verify, zipStore: zipStore, zipRead: zipRead, sha256: sha256, crc32: crc32 };
  global.AlmBundle = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
