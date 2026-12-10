const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
module.exports = () => {
  const h = require('./input-harness.cjs')(path.join(__dirname,'../index.html'));
  const source = fs.readFileSync(path.join(__dirname,'../parity-p30.js'),'utf8');
  const context = {module:{exports:{}}, window:h.window};
  vm.runInNewContext(source,context);
  return {api:context.module.exports,h};
};
