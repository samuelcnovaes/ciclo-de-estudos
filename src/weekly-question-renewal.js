/* Optional Monday renewal of the existing question stages in one planning. */
(function(root){
'use strict';
const key=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
function weekKey(value=new Date()){const date=new Date(value);if(!Number.isFinite(date.getTime()))return '';date.setHours(12,0,0,0);date.setDate(date.getDate()-(date.getDay()+6)%7);return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;}
const isQuestion=stage=>key(stage?.content)==='questoes'||stage?.curriculum?.phase==='questions'||key(stage?.unit)==='questoes';
function primaryStages(stages){const seen=new Set();return (stages||[]).filter(stage=>{if(!isQuestion(stage)||seen.has(stage.subjectId))return false;seen.add(stage.subjectId);return true;});}
function orderedStages(stages){const first=primaryStages(stages),ids=new Set(first.map(stage=>stage.id));return [...first,...(stages||[]).filter(stage=>!ids.has(stage.id))];}
function needsSync(state,now=new Date()){if(state.planner?.weeklyQuestionRenewal!==true||state.session)return false;const week=weekKey(now);if(!state.planner.weeklyQuestionLastWeek||week>state.planner.weeklyQuestionLastWeek)return true;const first=primaryStages(state.stages);return first.some((stage,index)=>stage.weeklyQuestionSince!==week||state.stages[index]?.id!==stage.id);}
function promote(state){const ordered=orderedStages(state.stages);if(ordered.every((stage,index)=>stage.id===state.stages[index]?.id))return false;state.stages=ordered;state.dailyPlan=null;return true;}
function counts(record,stage){if(!stage?.weeklyQuestionSince)return true;const date=new Date(record?.date);if(!Number.isFinite(date.getTime()))return false;return weekKey(date)>=stage.weeklyQuestionSince;}
function renew(state,now=new Date()){
 if(state.planner?.weeklyQuestionRenewal!==true)return false;
 const week=weekKey(now);if(!week)return false;
 if(state.session)return false;
 if(state.planner.weeklyQuestionLastWeek&&week<state.planner.weeklyQuestionLastWeek)return promote(state);
 const stages=state.stages||[],questions=primaryStages(stages).filter(stage=>stage.weeklyQuestionSince!==week);
 if(!questions.length&&state.planner.weeklyQuestionLastWeek===week)return promote(state);
 for(const stage of questions){stage.weeklyQuestionSince=week;stage.done=(state.history||[]).filter(record=>record.kind==='study'&&record.countPlan&&record.stageId===stage.id&&record.subjectId===stage.subjectId&&(record.roundId===state.roundId||stage.carriedHistoryIds?.includes(record.id))&&(!record.planningId||record.planningId===state.activePlanningId)&&counts(record,stage)).reduce((sum,record)=>sum+Math.max(0,Number(stage.mode==='task'?record.units:record.seconds)||0),0);delete stage.curriculumCompletedOn;}
 state.stages=orderedStages(stages);state.planner.weeklyQuestionLastWeek=week;state.dailyPlan=null;return true;
}
function summary(state,date,now=new Date()){
 const week=weekKey(date+'T12:00:00'),current=weekKey(now),records=(state.history||[]).filter(r=>r.kind==='study'&&r.countPlan&&weekKey(r.date)===week&&(!r.planningId||r.planningId===state.activePlanningId));
 return (state.stages||[]).filter(isQuestion).map(stage=>{let done=records.filter(r=>r.stageId===stage.id&&r.subjectId===stage.subjectId).reduce((sum,r)=>sum+Math.max(0,Number(stage.mode==='task'?r.units:r.seconds)||0),0);if(stage.weeklyQuestionSince===week)done=stage.done;if(week===current&&stage.mode!=='task'&&state.session?.stageId===stage.id)done+=Math.max(0,Number(state.session.elapsed)||0);return {stage,done,remaining:Math.max(0,stage.target-done),completed:done>=stage.target};});
}
root.CicloWeeklyQuestions={weekKey,isQuestion,primaryStages,orderedStages,needsSync,counts,renew,summary};
})(globalThis);
