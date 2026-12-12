(function (root) {
  "use strict";
  function snapshot(studies, version) {
    return { _schema: "rob-record-v1", engine: version, studies: JSON.parse(JSON.stringify(studies)) };
  }
  var api = { snapshot: snapshot };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RobRecord = api;
})(typeof window !== "undefined" ? window : globalThis);
