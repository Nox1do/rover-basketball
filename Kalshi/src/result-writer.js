// Rover result-field contract from CBB EF Score 0.0.18.
// This module never submits a form, saves results or processes tickets.
const fields=['h1','h2','ot','ft'];
const providers=['espn','fox','kalshi'];
const validPair=v=>Array.isArray(v)&&v.length===2&&v.every(x=>Number.isSafeInteger(x)&&x>=0);
const equal=(a,b)=>validPair(a)&&validPair(b)&&a.every((x,i)=>x===b[i]);
const fail=reason=>({ok:false,reason});
export const isCompletedRoverResult=status=>status==='2'||status==='3';

const savedPeriods=status=>status==='3'?['H1','H2']:['H1'];
const roverScoreId=(eventId,half,team)=>eventId+team+(half==='H1'?'Q2':'Q4')+'Basq';
const sameSavedValue=(saved,verified)=>/^\d+$/.test(saved)&&Number(saved)===Number(verified);

function compareSavedHalves(plan,status,readValue){
 const halves=savedPeriods(status);
 const differences=[];
 for(const half of halves){
  for(const team of ['T1','T2']){
   const id=roverScoreId(plan.eventId,half,team);
   const value=readValue(id);
   if(typeof value!=='string')return null;
   const saved=value.trim();
   const verified=plan.scoreFields.find(field=>field.id===id).value;
   if(!sameSavedValue(saved,verified))differences.push({id,half,team,saved,verified});
  }
 }
 return {status,halves,differences};
}
function savedReview(savedHalves){
 if(savedHalves.differences.length)return {...fail('ROVER_SAVED_HALVES_MISMATCH'),savedHalves};
 return {ok:true,savedHalves};
}

function matchResult(rover,row){
 const id=String(rover?.roverEventId??''),e=row?.event,s=row?.scores;
 if(!rover?.valid||!/^\d+$/.test(id)||e?.status!=='MATCHED'||!s)return fail('EVENT_CHANGED');
 const away=rover.away?.roverCode,home=rover.home?.roverCode;
 if(!away||!home||away===home||!e.rover)return fail('TEAM_ID_MAPPING_FAILED');
 const reverse=e.rover.away===home&&e.rover.home===away;
 if(!reverse&&(e.rover.away!==away||e.rover.home!==home))return fail('TEAM_ID_MAPPING_FAILED');
 return {ok:true,id,reverse,scores:s};
}

function readHalfScore(feed,half){
 if(!feed||feed.issue)return null;
 if(feed.state!=='FINAL'&&(half!=='H1'||!['LIVE','FINAL_PENDING'].includes(feed.state)))return null;
 const pair=feed[half.toLowerCase()];
 return validPair(pair)?pair:null;
}

export function inspectSavedHalves(adapter,rover,row){
 const match=matchResult(rover,row);
 if(!match.ok||adapter.getEditorEventId()!==match.id)return null;
 const container=adapter.getEditorContainer();
 if(!container)return null;
 const readValue=id=>{
  const controls=container.querySelectorAll('#'+CSS.escape(id));
  return controls.length===1?controls[0].value:undefined;
 };
 const status=readValue(match.id+'-Estado');
 if(!isCompletedRoverResult(status)||readValue(match.id+'-Edited')!=='0')return null;

 const halves=savedPeriods(status),cells=[];
 const {espn,fox,kalshi}=match.scores;
 const healthy=providers.every(name=>match.scores[name]&&!match.scores[name].issue);
 const finalAgrees=healthy&&providers.every(name=>match.scores[name].state==='FINAL')&&
  equal(espn.ft,fox.ft)&&equal(espn.ft,kalshi.ft);
 const liveAgrees=healthy&&status==='2'&&providers.every(name=>match.scores[name].state==='LIVE');

 for(const half of halves){
  const scores=providers.map(name=>readHalfScore(match.scores[name],half));
  const allowMissingKalshi=scores[2]===null&&(finalAgrees||liveAgrees);
  for(const [index,team] of ['T1','T2'].entries()){
   const id=roverScoreId(match.id,half,team);
   const value=readValue(id);
   if(typeof value!=='string')return null;
   const saved=value.trim(),sourceIndex=match.reverse?1-index:index;
   const sources=Object.fromEntries(providers.map((name,i)=>[name,scores[i]?.[sourceIndex]??null]));
   const observed=Object.values(sources).filter(score=>score!==null);
   const conflict=new Set(observed).size>1;
   const agreed=!conflict&&sources.espn!==null&&sources.fox!==null&&
    (sources.kalshi!==null||allowMissingKalshi);
   const verified=agreed?String(sources.espn):null;
   const state=conflict?'disputed':!agreed?'pending':sameSavedValue(saved,verified)?'match':'difference';
   cells.push({id,half,team,saved,verified,sources,state});
  }
 }
 return {status,halves,cells};
}

function complete(s){return fields.every(f=>validPair(s?.[f]))&&s.ft.every((x,i)=>x===s.h1[i]+s.h2[i]+s.ot[i]);}
export function buildResultPlan(rover,row){
 const match=matchResult(rover,row);
 if(!match.ok)return match;
 const {id,reverse,scores:s}=match;
 if(providers.some(p=>!s[p]||s[p].issue))return fail('SOURCE_UNAVAILABLE_OR_INVALID');
 for(const f of fields){
  const known=['espn','fox','kalshi'].map(p=>s[p][f]).filter(v=>v!==null&&v!==undefined);
  if(known.some(v=>!validPair(v)))return fail('INVALID_SCORE');
  if(known.some(v=>!equal(v,known[0])))return fail('MISMATCH');
 }
 const final=s.espn.state==='FINAL'&&s.fox.state==='FINAL';
 const anyFinal=providers.some(p=>['FINAL','FINAL_PENDING'].includes(s[p].state));
 let phase;
 if(final){
  // Kalshi must confirm final state and final score. Missing individual
  // partials can fall back to agreement between ESPN and FOX.
  if(s.kalshi.state!=='FINAL'||!equal(s.kalshi.ft,s.espn.ft))return fail('WAITING_FINAL');
  if(!complete(s.espn)||!complete(s.fox)||!fields.every(f=>equal(s.espn[f],s.fox[f])))return fail('INCOMPLETE_FINAL');
  phase='FINAL';
 }else{
  if(anyFinal)return fail('WAITING_FINAL');
  if(s.espn.state!=='LIVE'||s.fox.state!=='LIVE'||s.kalshi.state!=='LIVE'||!equal(s.espn.h1,s.fox.h1))return fail('WAITING_H1');
  phase='H1';
 }
 const scoreFields=[];
 for(let i=0;i<2;i++){
  const n=reverse?1-i:i,side='T'+(i+1);
  const values=phase==='FINAL'?{Q1:0,Q2:s.espn.h1[n],Q3:0,Q4:s.espn.h2[n],OT:s.espn.ot[n],TOT:s.espn.ft[n]}:{Q1:0,Q2:s.espn.h1[n],Q3:0,Q4:'',OT:'',TOT:s.espn.h1[n]};
  for(const [suffix,value] of Object.entries(values))scoreFields.push({id:id+side+suffix+'Basq',value:String(value)});
 }
 return {ok:true,eventId:id,phase,scoreFields,statusId:id+'-Estado',editedId:id+'-Edited',statusValue:phase==='FINAL'?'3':'2',reverse};
}

export function applyResultPlan(adapter,plan,isCurrent){
 if(!plan?.ok||typeof isCurrent!=='function'||!isCurrent())return fail('EVENT_CHANGED');
 const container=adapter.getEditorContainer();
 if(!container||adapter.getEditorEventId()!==plan.eventId)return fail('EVENT_CHANGED');
 const expected=[...plan.scoreFields,{id:plan.statusId,value:plan.statusValue},{id:plan.editedId,value:'1'}];
 const controls=new Map();
 for(const item of expected){
  const found=container.querySelectorAll('#'+CSS.escape(item.id));
  if(found.length!==1)return fail('MISSING_OR_DUPLICATE_CONTROLS');
  const el=found[0];
  if(!['INPUT','SELECT','TEXTAREA'].includes(el.tagName)||el.disabled)return fail('INVALID_CONTROLS');
  if(el.tagName==='SELECT'&&![...el.options].some(o=>o.value===item.value))return fail('INVALID_CONTROLS');
  controls.set(item.id,el);
 }
 const status=controls.get(plan.statusId).value;
 if(plan.phase==='H1'&&status==='3')return fail('ROVER_ALREADY_FINAL');
 if(!['0','1','2','3'].includes(status))return fail('ROVER_STATUS_BLOCKED');
 const current=()=>isCurrent()&&adapter.getEditorContainer()===container&&adapter.getEditorEventId()===plan.eventId&&[...controls].every(([id,el])=>el.isConnected&&container.querySelector('#'+CSS.escape(id))===el);
 if(!current())return fail('EVENT_CHANGED');
 const edited=controls.get(plan.editedId).value;
 let savedHalves;
 if(isCompletedRoverResult(status)){
  const compared=compareSavedHalves(plan,status,id=>controls.get(id).value);
  if(edited==='0'){
   savedHalves=compared;
   if(savedHalves.differences.length)return savedReview(savedHalves);
  }else if(compared.differences.length){
   return fail('ROVER_UNSAVED_HALVES');
  }
 }
 // Stage all DOM values synchronously, before dispatching any page handlers.
 // If an input rejects its value, restore the original snapshot without events.
 const changed=expected.slice(0,-1).filter(x=>controls.get(x.id).value!==x.value);
 if(!changed.length)return {ok:true,changed:false,phase:plan.phase,savedHalves};
 if(edited!=='1')changed.push(expected.at(-1));
 const snapshot=new Map([...controls].map(([id,el])=>[id,el.value]));
 const rollback=()=>{for(const [id,value] of snapshot){const el=controls.get(id);if(el.isConnected&&container.contains(el))el.value=value;}};
 try{
  for(const x of changed){controls.get(x.id).value=x.value;if(controls.get(x.id).value!==x.value)throw Error('Invalid value');}
  if(!current())throw Error('Editor changed');
 }catch{rollback();return fail('WRITE_REJECTED');}
 for(const x of changed){
  const el=controls.get(x.id);
  for(const type of ['input','change']){
   if(!current()){rollback();return fail('EDITOR_CHANGED_DURING_WRITE');}
   el.dispatchEvent(new Event(type,{bubbles:true}));
  }
 }
 if(!current()||expected.some(x=>controls.get(x.id).value!==x.value)){rollback();return fail('WRITE_REJECTED');}
 return {ok:true,changed:true,phase:plan.phase,savedHalves};
}
