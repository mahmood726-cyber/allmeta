// Shows a visible message when a shinylive R app has not rendered (blocked CDN/WebR, offline, timeout).
// Add to a generated shinylive export page: <script src="../load-guard.js" defer></script>
// Timeout: 90 s by default; override with ?guardMs=N.
(function () {
  var q = /[?&]guardMs=(\d+)/.exec(location.search);
  var ms = q ? parseInt(q[1], 10) : 90000;
  function stillLoading() {
    var w = document.querySelector('#root .loading-wrapper');
    return !!(w && w.offsetParent !== null && getComputedStyle(w).visibility !== 'hidden');
  }
  function show() {
    if (document.getElementById('shiny-load-failed') || !stillLoading()) return;
    var d = document.createElement('div');
    d.id = 'shiny-load-failed'; d.setAttribute('role', 'alert');
    d.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:99999;padding:14px 16px;background:#fff4d5;color:#5c4300;border-bottom:2px solid #c99a1c;font:15px/1.4 system-ui,sans-serif';
    d.innerHTML = '<strong>This R app has not loaded.</strong> It runs R in your browser (WebR) and needs to download the R runtime and packages; that download failed or is taking too long (offline, or a network filter blocking the file hosts). Check your connection and <a href="">reload the page</a>, or use the <a href="../../local-install/">local R install</a> instead.';
    document.body.appendChild(d);
    // A slow load is not a failed load: take the message away once the loading animation is gone.
    var watch = setInterval(function () { if (!stillLoading()) { clearInterval(watch); if (d.parentNode) d.parentNode.removeChild(d); } }, 1000);
  }
  window.addEventListener('unhandledrejection', function () { setTimeout(show, 15000); });
  setTimeout(show, ms);
})();
