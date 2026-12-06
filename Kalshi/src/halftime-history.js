// Historical evidence only; never merged into current normalized scores.
const storageKey='rs-kalshi-h1-history-v1';
const validPair=pair=>Array.isArray(pair)&&pair.length===2&&pair.every(n=>Number.isSafeInteger(n)&&n>=0);
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
const allowedEvidence=new Set(['LIVE_DATA_HALFTIME','PBP_END','PBP_CONTINUITY']);
const maxEntries=500, maxAge=30*24*60*60*1000;
export function createHalftimeHistory({storage=null,now=Date.now}={}){
 const memory=new Map();
 function valid(row){
  return row&&validPair(row.score)&&allowedEvidence.has(row.evidence)&&
   Number.isFinite(row.observedAt)&&Number.isFinite(new Date(row.sourceAt).getTime())&&
   typeof row.provider==='string'&&now()-row.observedAt<=maxAge&&row.observedAt<=now();
 }
 function load(){
  try{
   const parsed=JSON.parse(storage?.getItem(storageKey)??'{}');
   if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed)){
    for(const [key,row] of Object.entries(parsed)){
     if(valid(row)&&(!memory.has(key)||memory.get(key).sourceAt<row.sourceAt||
      (memory.get(key).sourceAt===row.sourceAt&&memory.get(key).observedAt<row.observedAt)))memory.set(key,row);
    }
   }
  }catch{}
 }
 function trim(){
  for(const [key,row] of memory)if(!valid(row))memory.delete(key);
  const ordered=[...memory].sort((a,b)=>b[1].observedAt-a[1].observedAt);
  for(const [key] of ordered.slice(maxEntries))memory.delete(key);
 }
 function update(key,score,details,{observedAt=now()}={}){
  load();trim();
  const previous=memory.get(key)??null;
  if(!score||score.issue||!validPair(score.h1)||!allowedEvidence.has(score.evidence?.h1)||
    details?.live_data_delayed===true||details?.result_pending===true)return {record:previous,correction:null};
  const timestamp=Number(details?.last_updated_ts);
  const sourceAt=Number.isFinite(timestamp)&&timestamp>0?timestamp*1000:observedAt;
  if(previous&&(sourceAt<previous.sourceAt||(sourceAt===previous.sourceAt&&observedAt<previous.observedAt)))
   return {record:previous,correction:null};
  const record={score:[...score.h1],evidence:score.evidence.h1,provider:typeof details?.provider==='string'?details.provider:'unknown',observedAt,sourceAt};
  if(!valid(record))return {record:previous,correction:null};
  const correction=previous&&!same(previous.score,record.score)?{previous:previous.score,current:record.score}:null;
  memory.set(key,record);trim();
  try{storage?.setItem(storageKey,JSON.stringify(Object.fromEntries(memory)));}catch{}
  return {record,correction};
 }
 return {update};
}
