import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../../'+p, import.meta.url),'utf8');
test('RoBBR citation matches on-disk pack reference 5',()=>{assert.match(read('benchmark/data/rob/SOURCE.md'),/Wang J, Cao W, Bao L, Zheng Y, Pasternak G, Wang K, Wang X, Paturi R, Bergen L/);});
