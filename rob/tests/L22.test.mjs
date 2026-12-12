import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../../'+p, import.meta.url),'utf8');
import Questions from '../RobQuestions.js';
import RC from '../../shared/rob-core.js';
test('signalling choices have labelled groups and an expanded answer key',()=>{const st={id:'x',answers:RC.suggestRoB2('').answers};const markup=Questions.render(st,0,{id:'D1'},RC,s=>s);assert.equal((markup.match(/<fieldset/g)||[]).length,3);assert.equal((markup.match(/<legend>/g)||[]).length,3);assert.match(markup,/NI: No information/);assert.match(markup,/data-panel='x-D1'/);});
test('render restores open panels and focus; radios remain visible',()=>{const h=read('rob/index.html');assert.doesNotMatch(h,/opts input \{[^}]*opacity:0/);assert.match(h,/if \(target\) target.focus\(\)/);assert.match(h,/el.open = openPanels\[key\]/);});
