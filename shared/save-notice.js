/* shared/save-notice.js — save to this browser, and say so on the page when it does not work.
 *
 *   AlmSaveNotice.save(key, text) → true when saved.
 *
 * localStorage.setItem throws when storage is full or blocked (private window). Without this, the page
 * either stopped before it redrew or looked as if the work was kept.
 */
(function (global) {
  "use strict";
  var ID = "alm-save-notice";

  function save(key, text) {
    var note = document.getElementById(ID);
    try {
      global.localStorage.setItem(key, text);
      if (note) note.remove();
      return true;
    } catch (e) {
      if (!note) {
        note = document.createElement("div");
        note.id = ID;
        note.setAttribute("role", "alert");
        note.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:99998;max-width:92vw;" +
          "padding:10px 14px;border-radius:10px;background:#912121;color:#fff;font:14px/1.4 system-ui,sans-serif";
        note.textContent = "Not saved: this browser's storage is full or blocked. Changes made now are lost when you close or reload this page.";
        document.body.appendChild(note);
      }
      return false;
    }
  }

  global.AlmSaveNotice = { save: save };
})(window);
