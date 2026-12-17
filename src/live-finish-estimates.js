/* Pure wall-clock estimates; never changes study progress or recorded times. */
(function(root){
 const nonnegative=value=>Math.max(0,Number(value)||0);
 function wallSeconds(seconds,session,pom={}){
  seconds=nonnegative(seconds);if(!seconds||session?.mode!=='pomodoro')return seconds;
  const work=Math.max(60,nonnegative(pom.work)*60||1500),rest=nonnegative(pom.rest)*60;
  if(session.phase==='rest')return seconds+nonnegative(session.phaseLeft)+Math.max(0,Math.ceil(seconds/work)-1)*rest;
  const first=nonnegative(session.phaseLeft)||work;
  return seconds+Math.max(0,Math.ceil((seconds-first)/work))*rest;
 }
 function prepare(blocks,{activeId,activeRemaining=null,activeName='',activeColor='#315fb3'}={}){
  let result=blocks.map(block=>({...block,estimateSeconds:nonnegative(block.estimateSeconds??block.seconds)}));
  if(activeId&&activeRemaining!==null){const matches=result.filter(b=>b.stageId===activeId&&!b.round),first=matches[0];result=result.filter(b=>b.stageId!==activeId||b.round);if(activeRemaining>0)result.unshift({...first,stageId:activeId,name:first?.name||activeName,color:first?.color||activeColor,round:0,mode:first?.mode||'time',estimateSeconds:nonnegative(activeRemaining),seconds:nonnegative(activeRemaining),active:true});}
  return result;
 }
 function timeline(blocks,{now=new Date(),elapsedDelta=0,session=null,pom={}}={}){
  let cumulative=0;const midnight=new Date(now);midnight.setHours(0,0,0,0);
  const result=blocks.map((block,index)=>{const seconds=Math.max(0,block.estimateSeconds-(block.active?nonnegative(elapsedDelta):0)),start=new Date(now.getTime()+wallSeconds(cumulative,session,pom)*1000);cumulative+=seconds;const end=new Date(now.getTime()+wallSeconds(cumulative,session,pom)*1000);return {...block,liveFinishIndex:index,remainingSeconds:seconds,seconds:block.mode==='task'?0:seconds,start:(start-midnight)/1000,end:(end-midnight)/1000,startAt:start,endAt:end};});
  return {blocks:result,current:result.find(b=>b.active&&b.remainingSeconds>0)?.endAt||null,end:result.length?result.at(-1).endAt:null};
 }
 function clock(date,now=new Date()){
  if(!date)return '—';const hh=String(date.getHours()).padStart(2,'0'),mm=String(date.getMinutes()).padStart(2,'0'),day=new Date(now);day.setHours(0,0,0,0);const next=new Date(date);next.setHours(0,0,0,0);const days=Math.round((next-day)/86400000);return hh+':'+mm+(days>0?' (+'+days+'d)':'');
 }
 root.CicloFinishEstimates={wallSeconds,prepare,timeline,clock};
})(globalThis);
