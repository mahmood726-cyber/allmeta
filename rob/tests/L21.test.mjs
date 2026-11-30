import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../../'+p, import.meta.url),'utf8');
import Plot from '../RobPlot.js';
const st={id:'x',label:'Trial with full label',framework:'RoB2',domains:[{id:'D1',name:'Randomization'}],confirmed:{}};
const helpers={domVerdict:()=> 'low',overallVerdict:()=> 'low',esc:s=>s,sym:()=>'+',colorVar:()=> '#000'};
test('plot includes rating and framework text, suggestion marks, and room for the legend',()=>{const p=Plot.render([st],helpers);assert.ok(p.width>=690);assert.match(p.markup,/<desc>Trial with full label \(RoB2\): D1 Randomization low suggested/);assert.match(p.markup,/>\+\?<\/text>/);});
