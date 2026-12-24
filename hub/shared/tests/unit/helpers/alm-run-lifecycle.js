// For page-vm.mjs tests: list this file last in `shared` so that a page which wraps its render
// function in window.alm.analysisLifecycle(render, ...) gets the function itself back and really
// renders. Every other window.alm.* call is absorbed, as with the helper's default stub.
(function () {
  var noop = new Proxy(function () {}, {
    get: function (t, k) { return k === Symbol.toPrimitive ? function () { return ''; } : (typeof k === 'symbol' ? undefined : noop); },
    apply: function () { return noop; }, construct: function () { return noop; },
  });
  globalThis.alm = new Proxy({}, {
    get: function (t, k) { return k === 'analysisLifecycle' ? function (fn) { return fn; } : (typeof k === 'symbol' ? undefined : noop); },
  });
})();
