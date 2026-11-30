import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {JSDOM} from 'jsdom';
const html=readFileSync('index.html','utf8');
const extract=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));
test('stage labels remain separate from activity, survive reorder and can be cleared',()=>{
 const dom=new JSDOM('<div id="stageEditor"></div>'),document=dom.window.document;
 const ctx={draft:[{subjectId:'ti',content:'Questões',additionalLabel:'Banco de dados e IA'}],subject:()=>({name:'Tecnologia da Informação'}),$:id=>document.getElementById(id),esc:v=>String(v).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;'),renderDraft:()=>{document.getElementById('stageEditor').innerHTML=ctx.draft.map((s,i)=>`<div class="edit-stage" data-index="${i}"></div>`).join('');}};
 runInNewContext(html.split('\n').find(line=>line.startsWith('function stageName(st){')),ctx);
 runInNewContext(extract('// Optional subject or notebook label','// Daily priorities are recurring'),ctx);
 assert.equal(ctx.stageName(ctx.draft[0]),'Tecnologia da Informação — Banco de dados e IA — Questões');
 ctx.renderDraft();let input=document.querySelector('input');assert.equal(input.value,'Banco de dados e IA');input.value='<caderno>';input.dispatchEvent(new dom.window.Event('input',{bubbles:true}));assert.equal(ctx.draft[0].content,'Questões');
 ctx.draft.unshift({subjectId:'ti',content:'Revisão'});ctx.renderDraft();input=document.querySelector('[data-stage-additional-label="1"]');assert.equal(input.value,'<caderno>');assert.equal(document.querySelector('caderno'),null);
 input.value='';input.dispatchEvent(new dom.window.Event('input',{bubbles:true}));assert.equal(ctx.stageName(ctx.draft[1]),'Tecnologia da Informação — Questões');
});
test('priority virtual stage carries label into calendar and timer without changing its goal',()=>{
 const ctx={};runInNewContext(extract('function dailyPriorityVirtualStage(','function startDailyPriority('),ctx);
 const stage=ctx.dailyPriorityVirtualStage({id:'p',subjectId:'ti',activity:'Questões',mode:'questions',target:10,estimate:1800,additionalLabel:'Banco de dados e IA'},'2026-11-30');
 assert.equal(stage.additionalLabel,'Banco de dados e IA');assert.equal(stage.content,'Questões');assert.equal(stage.target,1800);
});
test('priority topic has its own highlighted block and escapes user text',()=>{
 const ctx={esc:v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')};
 runInNewContext(extract('function dailyPriorityLabelMarkup(','function dailyPriorityCardMarkup('),ctx);
 const markup=ctx.dailyPriorityLabelMarkup({additionalLabel:'<IA & dados>'});assert.match(markup,/class="daily-priority-focus"/);assert.match(markup,/<strong>&lt;IA &amp; dados&gt;<\/strong>/);assert.equal(ctx.dailyPriorityLabelMarkup({}), '');
});
