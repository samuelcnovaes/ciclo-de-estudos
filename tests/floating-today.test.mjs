import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {JSDOM} from 'jsdom';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const block=html.split('// Floating daily total lives outside page content, so navigation cannot remove it.')[1].split('CicloTimerCheckpoint.recover(localStorage,KEY,state);')[0];
test('daily badge persists across navigation and updates elapsed without double counting saved time',()=>{
 const dom=new JSDOM('<body><main id="content"></main></body>');let saved=3600;let day='today';let reads=0;
 const state={session:{elapsed:60}};
 const ctx={paintFinishEstimates:()=>{},finishEstimatePlan:null,MutationObserver:dom.window.MutationObserver,document:dom.window.document,window:dom.window,state,Date,Math,String,setInterval:()=>{},sessionStage:s=>s,dayKey:()=>day,homeSharedStudyTotals:()=>{reads++;return {daily:saved+(state.session?.elapsed||0)};},render:()=>dom.window.document.querySelector('main').replaceChildren(),paintTimerTick:()=>{}};
 vm.createContext(ctx);vm.runInContext(block,ctx);ctx.render();
 const badge=ctx.document.getElementById('floatingToday');
 badge.firstElementChild.click();assert.equal(badge.classList.contains('is-minimized'),true);ctx.render();ctx.paintTimerTick();assert.equal(badge.classList.contains('is-minimized'),true);assert.equal(badge.firstElementChild.getAttribute('aria-expanded'),'false');badge.firstElementChild.click();assert.equal(badge.classList.contains('is-minimized'),false);assert.equal(badge.firstElementChild.getAttribute('aria-expanded'),'true');
 const focus=ctx.document.createElement('dialog');ctx.document.body.appendChild(focus);focus.setAttribute('open','');ctx.paintFloatingToday();assert.equal(badge.parentElement,focus);assert.equal(badge.style.position,'');
 const record=ctx.document.createElement('dialog');ctx.document.body.appendChild(record);record.setAttribute('open','');ctx.paintFloatingToday();assert.equal(badge.parentElement,record);record.removeAttribute('open');ctx.paintFloatingToday();assert.equal(badge.parentElement,focus);focus.removeAttribute('open');ctx.paintFloatingToday();assert.equal(badge.parentElement,ctx.document.body);
 assert.equal(badge.querySelector(':scope > strong').textContent,'01:01:00');
 state.session.elapsed=65;ctx.paintTimerTick();assert.equal(badge.querySelector(':scope > strong').textContent,'01:01:05');assert.equal(reads,2);
 ctx.render();assert.equal(ctx.document.getElementById('floatingToday'),badge);
 saved+=65;state.session=null;ctx.render();assert.equal(badge.querySelector(':scope > strong').textContent,'01:01:05');
 for(const [total,level] of [[10799,'low'],[10800,'medium'],[14400,'medium'],[14401,'high']]){saved=total;ctx.refreshFloatingToday();assert.equal(badge.dataset.level,level);}
 day='tomorrow';saved=0;ctx.paintFloatingToday();assert.equal(badge.querySelector(':scope > strong').textContent,'00:00:00');
 state.session={elapsed:100,unassigned:true};
 // Real aggregator excludes unassigned sessions; emulate that result.
 ctx.homeSharedStudyTotals=()=>({daily:0});ctx.refreshFloatingToday();assert.equal(badge.querySelector(':scope > strong').textContent,'00:00:00');
});
test('floating badge remains fixed and is hidden for login, loading and print',()=>{
 const css=html.split('<style id="floating-today-style">')[1].split('</style>')[0];
 assert.match(css,/position:fixed/);assert.match(css,/body\.login-required/);assert.match(css,/@media print/);assert.match(css,/right:max\(24px/);assert.match(css,/top:34vh/);
});
test('inline scripts parse',()=>{for(const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)){if(match[1].trim()&&!match[0].includes('application/json'))new vm.Script(match[1]);}});
