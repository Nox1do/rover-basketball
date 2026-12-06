import {loadDailyEvents} from './daily-events.js';
import {auditScores} from './score-audit.mjs';
const FOX_API_KEY='jE7yBJVRNAwdDesMgTzTXUUSx1It41Fq';
const hosts=new Set(['site.api.espn.com','api.foxsports.com','api.elections.kalshi.com']);
export function requestJson(url){
 const u=new URL(url);
 if(u.protocol!=='https:'||!hosts.has(u.hostname))return Promise.reject(Error('Unapproved API host'));
 return new Promise((resolve,reject)=>{
  const request=typeof GM_xmlhttpRequest==='function'?GM_xmlhttpRequest:typeof GM!=='undefined'&&typeof GM.xmlHttpRequest==='function'?GM.xmlHttpRequest.bind(GM):null;
  if(!request){reject(Error('Tampermonkey HTTP API unavailable'));return;}
  const opts={method:'GET',url,anonymous:true,timeout:15000,headers:{Accept:'application/json'},onload:r=>{try{if(r.status<200||r.status>=300)throw Error('HTTP '+r.status);if(r.finalUrl&&new URL(r.finalUrl).hostname!==u.hostname)throw Error('Unexpected redirect');resolve(JSON.parse(r.responseText));}catch(e){reject(e);}},onerror:()=>reject(Error('Network error')),ontimeout:()=>reject(Error('HTTP timeout')),onabort:()=>reject(Error('HTTP aborted'))};
  try{const result=request(opts);if(result?.catch)result.catch(reject);}catch(e){reject(e);}
 });
}
export function createBrowserService(resolver,getJson=requestJson){
 const cache=new Map();
 async function daily(day,{fresh=false}={}){
  const prior=cache.get(day);
  if(prior&&(!prior.done||(!fresh&&Date.now()-prior.time<15000)))return prior.promise;
  const entry={time:Date.now(),done:false};
  entry.promise=(async()=>{
   let espnEvents;
   const track=async url=>{const data=await getJson(url);if(new URL(url).hostname==='site.api.espn.com')espnEvents=data.events;return data;};
   const result=await loadDailyEvents(resolver,day,{getJson:track,foxApiKey:FOX_API_KEY});
   return {result,espnEvents};
  })();
  cache.set(day,entry);
  try{return await entry.promise;}catch(e){if(cache.get(day)===entry)cache.delete(day);throw e;}finally{entry.done=true;}
 }
 function candidates(snapshot,rover){
  return snapshot.result.events.filter(e=>e.status==='MATCHED'&&((e.rover.away===rover.away.roverCode&&e.rover.home===rover.home.roverCode)||(e.rover.home===rover.away.roverCode&&e.rover.away===rover.home.roverCode)));
 }
 async function scores(snapshot,event){
  const result=await auditScores({events:[event],espnEvents:snapshot.espnEvents,getJson,foxApiKey:FOX_API_KEY,concurrency:1});
  return result.events[0];
 }
 return {daily,candidates,scores};
}
