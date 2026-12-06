export function easternDate(iso){
  if(typeof iso!=="string"||!/(?:Z|[+-]\d{2}:\d{2})$/i.test(iso)||!Number.isFinite(Date.parse(iso)))return null;
  const p=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(iso)).map(x=>[x.type,x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

function validateDay(day){
  if(typeof day!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day+"T00:00:00Z"))||new Date(day+"T00:00:00Z").toISOString().slice(0,10)!==day)throw Error("Invalid schedule date");
}

export function normalizeEvents(provider,payload,day){
  validateDay(day);const result=new Map();
  const add=(id,time,away,home,extra={})=>{
    if(!id||!away||!home||away===home||easternDate(time)!==day)return;
    const row={provider,id:String(id),time,away:String(away),home:String(home),...extra};
    if(result.has(row.id)&&JSON.stringify(result.get(row.id))!==JSON.stringify(row))throw Error("Conflicting event ID: "+row.id);
    result.set(row.id,row);
  };
  const uri=(s,kind)=>typeof s==="string"?s.match(new RegExp("^basketball/cbk/"+kind+"/(\\d+)$"))?.[1]:null;
  if(provider==="espn"){
    if(!Array.isArray(payload?.events))throw Error("Invalid ESPN scoreboard");
    for(const x of payload.events){const c=x.competitions?.[0]?.competitors;if(!Array.isArray(c)||c.length!==2)continue;add(x.id,x.date,c.find(t=>t.homeAway==="away")?.team?.id,c.find(t=>t.homeAway==="home")?.team?.id);}
  }else if(provider==="fox"){
    if(!Array.isArray(payload?.sectionList))throw Error("Invalid FOX scoreboard");
    for(const s of payload.sectionList){if(s.id!==day.replaceAll("-",""))continue;if(!Array.isArray(s.events))throw Error("Invalid FOX section");for(const x of s.events){if(x.league!=="MCBB")continue;const t=x.entityLink?.layout?.tokens;if(!t||uri(t.eventUri,"events")!==String(t.id))continue;add(t.id,x.eventTime,uri(t.awayUri,"teams"),uri(t.homeUri,"teams"));}}
  }else if(provider==="kalshi"){
    if(!Array.isArray(payload?.milestones))throw Error("Invalid Kalshi milestones");
    for(const x of payload.milestones){const d=x.details;if(x.type==="basketball_game"&&d?.league==="NCAAMB"&&/^KXNCAAMBGAME-/.test(d.main_game_event_ticker||""))add(x.id,x.start_date,d.away_team_id,d.home_team_id,{ticker:d.main_game_event_ticker,...(Array.isArray(x.related_event_tickers)&&Array.isArray(x.primary_event_tickers)?{eventTickers:[...new Set([...x.primary_event_tickers,...x.related_event_tickers])]}:{}),...(typeof d.tier==='string'?{tier:d.tier}:{}),...(typeof d.source==='string'?{source:d.source}:{})});}
  }else throw Error("Unknown provider");
  return [...result.values()];
}

export function matchDailyEvents(resolver,{espn,fox,kalshi},day,{maxMinutes=45}={}){
  validateDay(day);if(!Number.isFinite(maxMinutes)||maxMinutes<0||maxMinutes>180)throw Error("Invalid time tolerance");
  const pair=e=>{const a=resolver.find(e.provider,e.away),b=resolver.find(e.provider,e.home);return a&&b&&a!==b?[a.rover,b.rover].sort().join(":"):null;};
  const index=list=>{const map=new Map();for(const e of list){if(easternDate(e.time)!==day)continue;const key=pair(e);if(key){const arr=map.get(key)||[];arr.push(e);map.set(key,arr);}}return map;};
  const ei=index(espn),fi=index(fox),ki=index(kalshi),events=[];
  for(const k of kalshi){
    if(easternDate(k.time)!==day)continue;
    const key=pair(k);if(!key){events.push({status:"UNKNOWN_TEAM",kalshi:k});continue;}
    const ep=ei.get(key)||[],fp=fi.get(key)||[],kp=ki.get(key)||[];
    if(ep.length>1||fp.length>1||kp.length>1){events.push({status:"AMBIGUOUS",kalshi:k});continue;}
    if(ep.length!==1||fp.length!==1){events.push({status:"MISSING_PROVIDER",kalshi:k,missing:[...(ep.length?[]:["espn"]),...(fp.length?[]:["fox"])]});continue;}
    const e=ep[0],f=fp[0],times=[e,f,k].map(x=>Date.parse(x.time)),deltaMinutes=(Math.max(...times)-Math.min(...times))/60000;
    if(deltaMinutes>maxMinutes){events.push({status:"TIME_MISMATCH",espn:e,fox:f,kalshi:k,deltaMinutes});continue;}
    const ref={provider:"espn",away:e.away,home:e.home};
    const foxOrder=resolver.matchPair(ref,{provider:"fox",first:f.away,second:f.home}),kalshiOrder=resolver.matchPair(ref,{provider:"kalshi",first:k.away,second:k.home});
    if(!foxOrder||!kalshiOrder)throw Error("Inconsistent pair index");
    events.push({status:"MATCHED",rover:{away:resolver.find("espn",e.away).rover,home:resolver.find("espn",e.home).rover},espn:e,fox:f,kalshi:k,foxOrder,kalshiOrder,deltaMinutes});
  }
  return {day,counts:{espn:espn.length,fox:fox.length,kalshi:kalshi.length,matched:events.filter(x=>x.status==="MATCHED").length},events};
}

export async function loadDailyEvents(resolver,day,{getJson,foxApiKey,maxMinutes=45}={}){
  validateDay(day);if(typeof getJson!=="function"||!foxApiKey)throw Error("getJson and FOX API key required");
  const d=day.replaceAll("-","");
  const espnUrl="https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?dates="+d+"&groups=50&limit=500";
  const foxUrl="https://api.foxsports.com/bifrost/v1/cbk/league/scores-segment/"+d+"?groupId=2&api-version=1.1&apikey="+encodeURIComponent(foxApiKey);
  const kalshi=async()=>{
    const base="https://api.elections.kalshi.com/trade-api/v2/milestones?category=Sports&type=basketball_game&competition=NCAAMB&minimum_start_date="+encodeURIComponent(day+"T00:00:00Z")+"&limit=200";
    const rows=[],seen=new Set();let last=-Infinity,cursor="";
    for(let p=0;p<50;p++){
      const data=await getJson(base+(cursor?"&cursor="+encodeURIComponent(cursor):""));if(!Array.isArray(data?.milestones))throw Error("Invalid Kalshi page");
      let past=false;
      for(const m of data.milestones){const time=Date.parse(m.start_date),date=easternDate(m.start_date);if(!date||time<last)throw Error("Unexpected Kalshi pagination order");last=time;if(date>day)past=true;if(date===day)rows.push(m);}
      if(past||!data.cursor)return {milestones:rows};
      if(seen.has(data.cursor))throw Error("Repeated Kalshi cursor");seen.add(data.cursor);cursor=data.cursor;
    }throw Error("Kalshi pagination incomplete");
  };
  const [e,f,k]=await Promise.all([getJson(espnUrl),getJson(foxUrl),kalshi()]);
  return matchDailyEvents(resolver,{espn:normalizeEvents("espn",e,day),fox:normalizeEvents("fox",f,day),kalshi:normalizeEvents("kalshi",k,day)},day,{maxMinutes});
}
