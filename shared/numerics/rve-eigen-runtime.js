/* Build input for ../rve-eigen.js; run build-rve-eigen.cjs after editing.
 * R eigen dispatch around LAPACK's DSYEVR and DGEEV, compiled to WebAssembly from
 * the netlib sources by lapack/build.mjs. See RVE-EIGEN.md for provenance and the
 * numerical contract, and LICENSES-rve-eigen.md for the licences.
 */
(function (global) {
  'use strict';
  var payload = /* EMBED_LAPACK */ null;
  var UNAVAILABLE = 'RVE: CR2 requires WebAssembly (blocked or unavailable)';
  var LOADING = 'RVE: CR2 eigen backend is still loading; retry when AlmRVEEigen.ready resolves';
  var backend = null, failure = null, loading = false;

  // The only functions the module imports. LAPACK reports a bad argument through
  // XERBLA, which must stop the fit.
  function imports() {
    return {env: {log: Math.log, cos: Math.cos, xerbla: function (name, info) {
      throw new Error('RVE: LAPACK refused argument ' + info);
    }}};
  }

  function decode(encoded) {
    return Uint8Array.from(atob(encoded), function (x) { return x.charCodeAt(0); });
  }

  function start(instance) {
    var e = instance.exports;
    return makeSolver(e.memory, e.__stack_pointer, e, Math.ceil(e.__heap_base.value / 16) * 16);
  }

  function makeSolver(memory, stack, symbols, start) {
    var stackTop = stack.value;
    var cursor = start;
    function alloc(n) {
      var p = cursor;
      cursor = Math.ceil((cursor + n) / 8) * 8;
      if (!Number.isSafeInteger(cursor) || cursor >= 0x80000000)
        throw new Error('RVE: LAPACK workspace is too large');
      if (cursor > memory.buffer.byteLength)
        memory.grow(Math.ceil((cursor - memory.buffer.byteLength) / 65536));
      return p;
    }
    function i32(x) { var p = alloc(4); new Int32Array(memory.buffer, p, 1)[0] = x; return p; }
    function f64(x) { var p = alloc(8); new Float64Array(memory.buffer, p, 1)[0] = x; return p; }
    function str(x) { var p = alloc(8); new Uint8Array(memory.buffer)[p] = x.charCodeAt(0); return p; }
    function check(info) {
      var code = new Int32Array(memory.buffer, info, 1)[0];
      if (code) throw new Error('RVE: LAPACK eigen failed (info=' + code + ')');
    }
    function solve(A, symmetric) {
      cursor = start;
      var n = A.length, np = i32(n), ap = alloc(n * n * 8);
      var data = new Float64Array(memory.buffer, ap, n * n);
      for (var j = 0; j < n; j++) for (var i = 0; i < n; i++) data[i + n*j] = A[i][j];
      var w = alloc(n * 8), z = alloc(n * n * 8), info = i32(0);
      var workq = alloc(8), args, nw;
      if (symmetric) {
        var support = alloc(2 * n * 4), iworkq = alloc(4);
        args = [str('V'), str('A'), str('L'), np, ap, np, f64(0), f64(0),
          i32(0), i32(0), f64(0), i32(0), w, z, np, support];
        symbols.dsyevr_.apply(null, args.concat([workq, i32(-1), iworkq, i32(-1), info, 1, 1, 1]));
        check(info);
        nw = new Float64Array(memory.buffer, workq, 1)[0];
        var ni = new Int32Array(memory.buffer, iworkq, 1)[0];
        symbols.dsyevr_.apply(null, args.concat([alloc(nw * 8), i32(nw), alloc(ni * 4), i32(ni), info, 1, 1, 1]));
      } else {
        var wi = alloc(n * 8);
        args = [str('N'), str('V'), np, ap, np, w, wi, alloc(8), np, z, np];
        symbols.dgeev_.apply(null, args.concat([workq, i32(-1), info, 1, 1]));
        check(info);
        nw = new Float64Array(memory.buffer, workq, 1)[0];
        symbols.dgeev_.apply(null, args.concat([alloc(nw * 8), i32(nw), info, 1, 1]));
        check(info);
        var imaginary = new Float64Array(memory.buffer, wi, n);
        var real = new Float64Array(memory.buffer, w, n);
        // R La_rg's conversion to complex storage, followed by robu's < cutoff.
        for (var c = 0; c < n; c++)
          if (Math.abs(imaginary[c]) > 10 * Number.EPSILON * Math.abs(real[c]))
            throw new Error('invalid comparison with complex values');
      }
      check(info);
      var values = Array.from(new Float64Array(memory.buffer, w, n));
      var order = Array.from({length: n}, function (_, i) { return i; });
      if (symmetric) order.reverse();
      else order.sort(function (i, j) { return Math.abs(values[j]) - Math.abs(values[i]); });
      var vectors = new Float64Array(memory.buffer, z, n*n);
      return {values: order.map(function (i) { return values[i]; }),
        vectors: Array.from({length: n}, function (_, i) {
          return order.map(function (j) { return vectors[i + n*j]; });
        })};
    }
    return function (A, symmetric) {
      try {
        return solve(A, symmetric);
      } finally {
        // An error thrown by XERBLA leaves the shadow stack pointer mid-frame.
        stack.value = stackTop;
      }
    };
  }

  function unavailable(e) {
    if (e && /^RVE:/.test(e.message)) return e;
    var error = new Error(UNAVAILABLE);
    error.cause = e;
    return error;
  }
  // Node and other non-browser hosts compile synchronously on first use.
  function loadSync() {
    if (backend || failure) return;
    try {
      if (typeof WebAssembly !== 'object') throw new ReferenceError('WebAssembly is not defined');
      backend = start(new WebAssembly.Instance(new WebAssembly.Module(decode(payload)), imports()));
    } catch (e) {
      failure = unavailable(e);
    }
  }
  // Browsers compile and instantiate asynchronously at page load, so no
  // main-thread synchronous compile limit or CSP sync path is involved.
  function loadAsync() {
    loading = true;
    var chain;
    try {
      if (typeof WebAssembly !== 'object') throw new ReferenceError('WebAssembly is not defined');
      chain = WebAssembly.compile(decode(payload)).then(function (module) {
        return WebAssembly.instantiate(module, imports());
      }).then(function (instance) { backend = start(instance); });
    } catch (e) {
      chain = Promise.reject(e);
    }
    return chain.then(function () { loading = false; }, function (e) {
      loading = false;
      failure = unavailable(e);
      throw failure;
    });
  }

  // all.equal.numeric excludes exactly equal entries before computing its
  // target scale and mean relative difference. It does not use a max norm.
  // Its sums use the pinned Windows R long-double sum() (64 significand bits).
  var bits = new DataView(new ArrayBuffer(8));
  function roundShift(n, shift) {
    if (shift <= 0) return n << BigInt(-shift);
    var k = BigInt(shift), q = n >> k, remainder = n - (q << k);
    var half = 1n << (k - 1n);
    return q + (remainder > half || (remainder === half && (q & 1n)) ? 1n : 0n);
  }
  function rPositiveSum(xs) {
    var total = 0n, exponent = 0;
    for (var x of xs) {
      if (!Number.isFinite(x)) return x;
      if (x === 0) continue;
      bits.setFloat64(0, x, false);
      var raw = bits.getBigUint64(0, false), field = Number((raw >> 52n) & 2047n);
      var mantissa = raw & ((1n << 52n) - 1n);
      var e = field ? field - 1075 : -1074;
      if (field) mantissa |= 1n << 52n;
      if (!total) { total = mantissa; exponent = e; }
      else {
        var common = Math.min(exponent, e);
        total = (total << BigInt(exponent - common)) + (mantissa << BigInt(e - common));
        exponent = common;
      }
      var excess = total.toString(2).length - 64;
      if (excess > 0) { total = roundShift(total, excess); exponent += excess; }
      if (total >= (1n << 64n)) { total >>= 1n; exponent++; }
    }
    if (exponent < -1074) {
      total = roundShift(total, -1074 - exponent);
      exponent = -1074;
    }
    return Number(total) * Math.pow(2, exponent);
  }
  function allEqual(a, b, tolerance) {
    var pairs = a.map(function (v, i) { return [v, b[i]]; })
      .filter(function (p) { return p[0] !== p[1]; });
    var n = pairs.length;
    if (!n) return true;
    var scale = rPositiveSum(pairs.map(function (p) { return Math.abs(p[0]) / n; }));
    if (!Number.isFinite(scale) || !(scale > tolerance)) scale = 1;
    return rPositiveSum(pairs.map(function (p) {
      return Math.abs(p[0] - p[1]) / (n * scale);
    })) <= tolerance;
  }
  function isSymmetric(A) {
    var n = A.length, tolerance = 100 * Number.EPSILON;
    if (n > 1) {
      var edge = Array.from(new Set([0, 1, n - 2, n - 1]));
      for (var i of edge)
        if (!allEqual(A[i], A.map(function (r) { return r[i]; }), 8 * tolerance)) return false;
    }
    return allEqual(A[0].flatMap(function (_, i) {
      return A.map(function (r) { return r[i]; });
    }), A.flat(), tolerance);
  }
  function eigen(A) {
    var n = A.length;
    if (!n || A.some(function (r) { return r.length !== n; })) throw new Error('RVE: invalid eigen matrix');
    if (A.some(function (r) { return !r.every(Number.isFinite); }))
      throw new Error("infinite or missing values in 'x'");
    if (n === 1) return {values: [A[0][0]], vectors: [[1]]};
    if (!backend && !failure && !loading) loadSync();
    if (failure) throw failure;
    if (!backend) throw new Error(LOADING);
    return backend(A, isSymmetric(A));
  }
  eigen.isSymmetric = isSymmetric;
  // 'loading' only while the browser's asynchronous compile is pending.
  eigen.status = function () {
    return backend ? 'ready' : failure ? 'failed' : loading ? 'loading' : 'idle';
  };
  var isNode = typeof process === 'object' && process !== null && !!process.versions &&
    typeof process.versions.node === 'string';
  if (isNode) {
    eigen.ready = Promise.resolve().then(function () { loadSync(); if (failure) throw failure; });
  } else {
    eigen.ready = loadAsync();
  }
  // Callers that never fit CR2 must not see an unhandled rejection.
  eigen.ready.catch(function () {});
  if (typeof module !== 'undefined' && module.exports) module.exports = eigen;
  global.AlmRVEEigen = eigen;
})(typeof window !== 'undefined' ? window : globalThis);
