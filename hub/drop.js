/* hub/drop.js: drop a spreadsheet on the home page's front door and land in "Analyse my data" with it loaded.
 * The file never leaves the browser: its bytes go into sessionStorage (this tab only) and the analysis page reads them once and removes them. */
(function () {
  "use strict";
  var box = document.getElementById("hub-drop"), inp = document.getElementById("hub-file"), note = document.getElementById("hub-drop-note");
  if (!box || !inp) return;
  var MAX = 3 * 1024 * 1024;
  function say(t) { if (note) note.textContent = t; }
  function send(f) {
    if (!f) return;
    if (f.size > MAX) { say("That file is over 3 MB. Open Analyse my data and drop it there."); return; }
    var r = new FileReader();
    r.onload = function () {
      try {
        var u = new Uint8Array(r.result), s = "", i; for (i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
        window.sessionStorage.setItem("alm-handoff", JSON.stringify({ name: f.name, type: f.type, b64: btoa(s) }));
        window.location.href = "./analyse-my-data/?handoff=1";
      } catch (e) { say("Your browser would not pass the file on. Open Analyse my data and drop it there."); }
    };
    r.onerror = function () { say("The file could not be read."); };
    r.readAsArrayBuffer(f);
  }
  ["dragenter", "dragover"].forEach(function (ev) { box.addEventListener(ev, function (e) { e.preventDefault(); box.classList.add("over"); }); });
  ["dragleave", "drop"].forEach(function (ev) { box.addEventListener(ev, function (e) { e.preventDefault(); box.classList.remove("over"); }); });
  box.addEventListener("drop", function (e) { send(e.dataTransfer && e.dataTransfer.files[0]); });
  inp.addEventListener("change", function () { send(inp.files[0]); });
})();
