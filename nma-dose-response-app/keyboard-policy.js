(function(root) {
 function panelKey(key) { return key === "Enter" || key === " "; }
 function shortcut(key, modified, editable) { return key === '?' && !modified && !editable; }
 root.NmaKeyboard = {panelKey, shortcut};
})(globalThis);
