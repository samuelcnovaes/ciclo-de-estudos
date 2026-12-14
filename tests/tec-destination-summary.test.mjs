import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
function setup(events){
 const dom=new JSDOM('<div class="account-menu"></div><dialog id="focusDialog"></dialog>',{url:'https://samuelcnovaes.github.io/ciclo-de-estudos/',runScripts:'outside-only'}),w=dom.window;
 w.structuredClone=structuredClone;w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 let state={ui:{tecIntegrationEnabled:true},activeExamId:'exam',activePlanningId:'plan',roundId:'round',subjects:[{id:'a',name:'Direito Tributário'},{id:'b',name:'Auditoria'}],stages:[],history:[],questionNotebooks:[{id:'a1',subjectId:'a',course:'TEC — CESGRANRIO',title:'Tributos',topic:'Tributos',courseUrl:'https://www.tecconcursos.com.br/questoes/cadernos/123'},{id:'a2',subjectId:'a',course:'TEC — CESGRANRIO',title:'Crédito',topic:'Crédito',courseUrl:'https://www.tecconcursos.com.br/questoes/cadernos/123'},{id:'a3',subjectId:'a',course:'FGV <texto>',title:'Outro destino',topic:'Outro destino'},{id:'b1',subjectId:'b',course:'TEC — Auditoria FGV',title:'Riscos',topic:'Riscos',courseUrl:'https://www.tecconcursos.com.br/questoes/cadernos/456'}],session:{elapsed:90,running:false,tec:{id:'session',startedAt:Date.now(),events}}};
 const api={getState:()=>state,setState:s=>state=s,accountId:'account',uid:()=>w.crypto.randomUUID(),esc:v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'),settle:()=>{},sessionStage:()=>({}),stageName:()=>'',isTask:()=>false,activityKey:s=>s?.toLowerCase(),persist:()=>true,render:()=>{},updateTimer:()=>{},rememberTopic:()=>{},applyRecord:()=>{},time:String,toast:()=>{}};
 w.eval(readFileSync('src/tec-session.js','utf8'));w.eval(readFileSync('src/theory-tracker.js','utf8'));w.eval(readFileSync('src/tec-planner-bridge.js','utf8'));w.CicloTecPlanner.install(api);
 const open=()=>new Promise(resolve=>{w.document.addEventListener('ciclo-tec-response',e=>resolve(JSON.parse(e.detail)),{once:true});w.document.dispatchEvent(new w.CustomEvent('ciclo-tec-request',{detail:JSON.stringify({channel:'ciclo-tec-v1',direction:'request',requestId:'finish',type:'finish',sessionId:'session',context:{accountId:'account',examId:'exam',planningId:'plan'},payload:{events}})}));});
 const change=(row,field,value)=>{const input=w.document.querySelectorAll('.tec-batch-row')[row].querySelector('[data-tec-field="'+field+'"]');input.value=value;input.dispatchEvent(new w.Event('change',{bubbles:true}));};
 return {w,open,change,state:()=>state,summary:()=>w.document.getElementById('tecBatchDestinations')};
}
const event=(id,subject,topic,elapsed,notebookId)=>({id,subject,topic,elapsed,notebookId,correct:1,wrong:0,bank:'CESGRANRIO'});
test('top summary counts materials once across topics and follows live destination and subject changes',async()=>{
 const t=setup([event('1','Direito Tributário','Tributos',30,'123'),event('2','Direito Tributário','Crédito',90,'123')]);try{
 assert.equal((await t.open()).ok,true);const host=t.summary();assert.equal(host.dataset.subjectCount,'1');assert.equal(host.dataset.notebookCount,'1');assert.equal(host.querySelectorAll('li').length,1);assert.match(host.textContent,/TEC — CESGRANRIO/);assert.match(host.textContent,/2 tópicos · 2 questões/);assert.equal(host.classList.contains('is-multiple'),false);assert.ok(host.compareDocumentPosition(t.w.document.getElementById('tecBatchForm'))&4);
 t.change(0,'notebook','a3');assert.equal(host.dataset.notebookCount,'2');assert.match(host.textContent,/mais de um caderno/);assert.equal(host.classList.contains('is-multiple'),true);assert.match(host.textContent,/FGV <texto>/);assert.equal(host.querySelector('texto'),null);
 t.change(1,'notebook','a3');assert.equal(host.dataset.notebookCount,'1');assert.equal(host.classList.contains('is-multiple'),false);
 t.change(1,'subject','b');assert.equal(host.dataset.subjectCount,'2');assert.equal(host.dataset.unlinkedCount,'1');assert.match(host.textContent,/mais de uma matéria/);assert.match(host.textContent,/sem caderno identificado/);t.change(1,'notebook','b1');assert.equal(host.dataset.unlinkedCount,'0');assert.equal(host.dataset.notebookCount,'2');assert.match(host.textContent,/TEC — Auditoria FGV/);
 }finally{t.w.close();}
});
test('mixed-material summary names all destinations and saving uses those same notebook bindings',async()=>{
 const t=setup([event('1','Direito Tributário','Tributos',30,'123'),event('2','Direito Tributário','Crédito',60,'123'),event('3','Auditoria','Riscos',90,'456')]);try{
 assert.equal((await t.open()).ok,true);const host=t.summary();assert.equal(host.dataset.subjectCount,'2');assert.equal(host.dataset.notebookCount,'2');assert.match(host.textContent,/mais de um caderno/);assert.match(host.textContent,/mais de uma matéria/);assert.match(host.textContent,/Direito Tributário/);assert.match(host.textContent,/Auditoria/);
 t.w.document.getElementById('tecBatchForm').dispatchEvent(new t.w.Event('submit',{cancelable:true}));assert.equal(t.state().history.length,3);assert.deepEqual(t.state().history.map(h=>h.questionNotebookId),['a1','a2','b1']);assert.equal(t.state().history.reduce((n,h)=>n+h.seconds,0),90);
 }finally{t.w.close();}
});
test('session and notebook statistics recalculate percentages after edits and regrouping',async()=>{
 const t=setup([event('1','Direito Tributário','Tributos',30,'123'),event('2','Auditoria','Riscos',90,'456')]);try{
 assert.equal((await t.open()).ok,true);
 t.change(0,'correct','3');t.change(0,'wrong','1');t.change(1,'correct','1');t.change(1,'wrong','1');
 const host=t.summary(),session=host.querySelector('.tec-save-stats');assert.match(session.textContent,/6 questões/);assert.match(session.textContent,/4 acertos · 66,7%/);assert.match(session.textContent,/2 erros · 33,3%/);
 const books=host.querySelectorAll('li .tec-save-stats');assert.match(books[0].textContent,/75% de aproveitamento/);assert.match(books[1].textContent,/50% de aproveitamento/);
 t.change(1,'correct','0');t.change(1,'wrong','0');assert.match(host.querySelectorAll('li .tec-save-stats')[1].textContent,/— de aproveitamento/);assert.doesNotMatch(host.textContent,/NaN|Infinity/);
 t.change(0,'correct','0');t.change(0,'wrong','0');assert.match(host.querySelector('.tec-save-stats').textContent,/0 questões/);assert.match(host.querySelector('.tec-save-stats').textContent,/— de aproveitamento/);
 }finally{t.w.close();}
});
test('destination links scroll to the corresponding row and focus its binding field',async()=>{
 const t=setup([event('1','Direito Tributário','Tributos',30,'123'),event('2','Auditoria','Riscos',90,'456')]);try{
 assert.equal((await t.open()).ok,true);const cards=t.w.document.querySelectorAll('.tec-batch-row');let scrolled=null;
 for(const card of cards)card.scrollIntoView=()=>{scrolled=card;};
 const click=index=>t.summary().querySelector('[data-tec-destination-row="'+index+'"]').click();
 click(1);assert.equal(scrolled,cards[1]);assert.equal(t.w.document.activeElement,cards[1].querySelector('[data-tec-field="notebook"]'));assert.equal(t.w.location.hash,'');
 t.change(1,'subject','__new__');assert.equal(t.summary().dataset.unlinkedCount,'1');assert.equal(cards[1].classList.contains('tec-destination-missing'),true);click(1);assert.equal(t.w.document.activeElement,cards[1].querySelector('[data-tec-field="subject"]'));
 t.change(1,'subject','b');t.change(1,'notebook','b1');assert.equal(t.summary().dataset.unlinkedCount,'0');assert.equal(cards[1].classList.contains('tec-destination-missing'),false);click(0);assert.equal(scrolled,cards[0]);
 }finally{t.w.close();}
});
