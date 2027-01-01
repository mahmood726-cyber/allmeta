'use strict';
importScripts('tabs.js');
self.onmessage = function (event) {
  try {
    const { id, text, settings } = event.data;
    const tab = NewMethods.TABS.find(t => t.id === id);
    if (!tab) throw new Error('Unknown method.');
    importScripts(tab.libraryScript);
    self.postMessage({ result: NewMethods.compute(id, text, settings) });
  } catch (error) {
    self.postMessage({ error: error.message || String(error) });
  }
};
