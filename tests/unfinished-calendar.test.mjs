import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const code=html.split('// Keep started, unfinished stages visible even when the daily projection moves them.')[1].split('// Floating daily total')[0];
function setup(stages,projection={}){const state={stages,planner:{startTime:'08:00'}};const c={state,Date,Math,Number,Set,dayKey:d=>d.toISOString().slice(0,10),live:s=>s.done,taskMode:()=>false,isTask:s=>s.mode==='task',stageName:s=>s.id,subject:()=>({color:'#123456'}),projectCycle:()=>structuredClone(projection)};vm.createContext(c);vm.runInContext(code,c);return c;}
const today=new Date().toISOString().slice(0,10),end=new Date(today+'T23:59:59');
test('partially finished stages remain today even when projection has no daily capacity',()=>{const c=setup([{id:'portugues',target:3300,done:2200},{id:'estatistica',target:4200,done:3100}]);const blocks=c.projectCycle(end)[today];assert.equal(blocks.length,2);assert.equal(blocks[0].seconds,1100);assert.equal(blocks[1].seconds,1100);assert.equal(blocks[0].round,0);});
test('does not duplicate visible stages or bring completed or unstarted stages into today',()=>{const stages=[{id:'visible',target:100,done:10},{id:'done',target:100,done:100},{id:'new',target:100,done:0}];const c=setup(stages,{[today]:[{stageId:'visible',round:0,start:0,end:90,seconds:90}]});assert.equal(c.projectCycle(end)[today].length,1);});
test('task units and active elapsed progress are preserved without changing source state',()=>{const stages=[{id:'task',target:10,done:3,mode:'task',unit:'questões'}];const c=setup(stages);const before=JSON.stringify(stages);const b=c.projectCycle(end)[today][0];assert.equal(b.units,7);assert.equal(b.seconds,0);assert.equal(JSON.stringify(stages),before);stages[0].done=10;assert.equal(c.projectCycle(end)[today],undefined);});
