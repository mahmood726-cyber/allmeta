/* Dedicated worker: terminating it cancels synchronous optimization immediately. */
'use strict';
importScripts('copula.js');
self.onmessage = function (event) {
  try {
    var request = event.data;
    self.postMessage({ fit: self.DtaCopula.fit(request.data, request.margin, request.family) });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
