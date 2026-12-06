import {readFileSync} from 'node:fs';
const report=JSON.parse(readFileSync(process.argv[2],'utf8'));
const base='https://api.elections.kalshi.com/trade-api/v2';
const json=async url=>{const r=await fetch(url,{signal:AbortSignal.timeout(20000),headers:{Accept:'application/json'}});if(!r.ok)throw Error('HTTP '+r.status);return r.json();};
const equal=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===2&&b.length===2&&a.every((x,i)=>x===b[i]);
const valid=x=>Number.isSafeInteger(x)&&x>=0;
const points=x=>x&&valid(x.away_points)&&valid(x.home_points)?[x.away_points,x.home_points]:null;
const secs=x=>{const m=String(x??'').match(/^(\d{1,2}):(\d{2})$/);return m&&Number(m[2])<60?Number(m[1])*60+Number(m[2]):null;};
const nonScore=new Set(['rebound','turnover','twopointmiss','threepointmiss','freethrowmiss','personalfoul','shootingfoul','offensivefoul','officialtimeout','timeout','opentip','jumpball','steal','block','substitution']);
const scoreTypes={twopointmade:2,threepointmade:3,freethrowmade:1};
function boundary(previous,next,away,home,duration){
 if(!previous||!next)return null;
 const a=points(previous),b=points(next),end=secs(previous.clock),start=secs(next.clock);
 if(!a||!b||end===null||start===null||end>120||start>duration||start<duration-120||previous.sequence>=next.sequence)return null;
 let pre;
 if(nonScore.has(next.event_type))pre=b;
 else if(Object.hasOwn(scoreTypes,next.event_type)){
  const ix=next.attribution===away?0:next.attribution===home?1:-1;
  if(ix<0)return null;
  pre=[...b];pre[ix]-=scoreTypes[next.event_type];
 }else return null;
 return equal(a,pre)?a:null;
}
const counts={eligible:0,empty:0,pbp:0,errors:0,h1:{existing:0,added:0,match:0,mismatch:0,unverified:0},h2:{existing:0,added:0,match:0,mismatch:0,unverified:0},ot:{existing:0,added:0,match:0,mismatch:0,unverified:0}};
const rows=report.events.filter(r=>r.event.status==='MATCHED'&&r.scores.kalshi?.state==='FINAL');
counts.eligible=rows.length;
let cursor=0;
async function worker(){for(;;){
 const r=rows[cursor++];if(!r)return;
 const k=r.scores.kalshi,e=r.event,orient=p=>p&&[p[e.kalshiOrder.awayIndex],p[e.kalshiOrder.homeIndex]];
 for(const f of ['h1','h2','ot'])if(k[f])counts[f].existing++;
 try{
  const s=await json(base+'/live_data/milestone/'+e.kalshi.id+'/game_stats');
  if(!s.pbp?.periods?.length){counts.empty++;continue;}counts.pbp++;
  const periods=new Map();
  let bad=false;
  for(const p of s.pbp.periods){
   if(!Number.isInteger(p.period_number)||periods.has(p.period_number)){bad=true;break;}
   const events=(p.events??[]).filter(x=>Number.isSafeInteger(x.sequence)&&points(x)).sort((a,b)=>a.sequence-b.sequence);
   if(events.length)periods.set(p.period_number,{first:events[0],last:events.at(-1)});
  }
  if(bad)continue;
  const end1=boundary(periods.get(1)?.last,periods.get(2)?.first,e.kalshi.away,e.kalshi.home,1200);
  const end2=boundary(periods.get(2)?.last,periods.get(3)?.first,e.kalshi.away,e.kalshi.home,300);
  const h1=k.h1??orient(end1);
  const regulation=Array.isArray(k.ot)&&k.ot.every(v=>v===0)?k.ft:(k.ft&&k.ot?k.ft.map((x,i)=>x-k.ot[i]):orient(end2));
  const h2=h1&&regulation&&regulation.every((x,i)=>x>=h1[i])?regulation.map((x,i)=>x-h1[i]):null;
  const ot=k.ft&&regulation&&k.ft.every((x,i)=>x>=regulation[i])?k.ft.map((x,i)=>x-regulation[i]):null;
  for(const [f,value] of Object.entries({h1,h2,ot})){
   if(k[f]||!value)continue;
   const c=counts[f];c.added++;
   const a=r.scores.espn?.[f],b=r.scores.fox?.[f];
   if(!a||!b||!equal(a,b))c.unverified++;
   else if(equal(a,value))c.match++;
   else{c.mismatch++;console.log('EXPERIMENT_MISMATCH '+JSON.stringify({ticker:e.kalshi.ticker,field:f,value,espn:a,fox:b}));}
  }
 }catch(err){counts.errors++;console.log('EXPERIMENT_ERROR '+JSON.stringify({ticker:e.kalshi.ticker,error:err.message}));}
}}
await Promise.all(Array.from({length:4},worker));
console.log('EXPERIMENT_COUNTS '+JSON.stringify({day:report.day,...counts}));
