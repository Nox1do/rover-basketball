import {normalizeEspn,normalizeFox,normalizeKalshi,compareScores,classifyVerification} from './score-normalizer.mjs';
const base='https://api.elections.kalshi.com/trade-api/v2/live_data';
const message=e=>e instanceof Error?e.message:String(e);
export async function auditScores({events,espnEvents,getJson,foxApiKey,concurrency=4}){
  if(!Array.isArray(events)||!Array.isArray(espnEvents)||typeof getJson!=='function'||!foxApiKey||!Number.isInteger(concurrency)||concurrency<1||concurrency>12)throw Error('Invalid score audit configuration');
  const valid=events.filter(e=>e.status==='MATCHED'),byEspn=new Map(espnEvents.map(e=>[String(e.id),e]));
  const live=new Map(),batchErrors=new Map();
  for(let i=0;i<valid.length;i+=100){
    const ids=valid.slice(i,i+100).map(e=>e.kalshi.id),allowed=new Set(ids);
    try{
      const data=await getJson(base+'/batch?'+ids.map(id=>'milestone_ids='+encodeURIComponent(id)).join('&'));
      if(!Array.isArray(data?.live_datas))throw Error('Invalid Kalshi batch');
      for(const item of data.live_datas){if(!allowed.has(item.milestone_id))continue;if(live.has(item.milestone_id))throw Error('Duplicate live milestone');live.set(item.milestone_id,item);}
    }catch(e){for(const id of ids){live.delete(id);batchErrors.set(id,message(e));}}
  }
  const results=new Array(events.length);let cursor=0;
  async function worker(){
    for(;;){
      const i=cursor++;if(i>=events.length)return;
      const event=events[i],scores={},errors={};
      if(event.status!=='MATCHED'){results[i]={event,scores,errors:{event:event.status},comparison:compareScores([null,null,null]),verification:classifyVerification({})};continue;}
      const read=async(provider,fn)=>{try{scores[provider]=await fn();}catch(e){errors[provider]=message(e);}};
      await read('espn',()=>normalizeEspn(byEspn.get(event.espn.id),event));
      const k=live.get(event.kalshi.id),scheduled=k?.details?.status==='scheduled';
      // Even when Kalshi is scheduled, ESPN's status might disagree: fetch FOX
      // unless both sources have no evidence the game has started.
      const skipFox=scheduled&&scores.espn?.state==='UNCONFIRMED';
      if(!skipFox)await read('fox',async()=>normalizeFox(await getJson('https://api.foxsports.com/bifrost/v1/cbk/event/'+encodeURIComponent(event.fox.id)+'/data?api-version=1.1&apikey='+encodeURIComponent(foxApiKey)),event));
      await read('kalshi',async()=>{
        if(!k)throw Error(batchErrors.get(event.kalshi.id)??'Missing live milestone');
        let stats=null;
        if(!scheduled){try{stats=await getJson(base+'/milestone/'+encodeURIComponent(event.kalshi.id)+'/game_stats');}catch(e){errors.kalshiPbp=message(e);}}
        return normalizeKalshi(k,stats,event);
      });
      results[i]={event,scores,errors,comparison:compareScores([scores.espn,scores.fox,scores.kalshi]),verification:classifyVerification(scores)};
    }
  }
  await Promise.all(Array.from({length:Math.min(concurrency,events.length)},worker));
  const counts=Object.fromEntries(['h1','h2','ot','ft'].map(field=>[field,Object.fromEntries(['MATCH','MISMATCH','MISSING'].map(status=>[status,results.filter(r=>r.comparison[field]===status).length]))]));
  return {counts,events:results};
}
