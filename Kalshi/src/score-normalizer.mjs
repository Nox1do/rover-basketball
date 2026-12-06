const fields = ['h1', 'h2', 'ot', 'ft'];
const blank = state => ({state, h1:null, h2:null, ot:null, ft:null, otPeriods:null});
const point = value => (typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value.trim()))) && Number.isSafeInteger(Number(value)) && Number(value)>=0 ? Number(value) : null;
const pair = (a,b) => [a,b].every(x=>x!==null) ? [a,b] : null;
const eq = (a,b) => a!==null && b!==null && a[0]===b[0] && a[1]===b[1];
const sub = (a,b) => a&&b&&a.every((x,i)=>x>=b[i]) ? a.map((x,i)=>x-b[i]) : null;
const add = (a,b) => a&&b ? a.map((x,i)=>x+b[i]) : null;
const total = list => list.reduce(add,[0,0]);
function requireMatch(match, provider, id){
  if(match?.status!=='MATCHED'||!id||String(id)!==match[provider]?.id)throw Error('Unverified '+provider+' event');
}
function align(rows, match, provider){
  const ref=match[provider];
  if(rows.length!==2||rows[0].id===rows[1].id)throw Error('Invalid '+provider+' teams');
  const order=provider==='espn'?{awayIndex:0,homeIndex:1}:match[provider+'Order'];
  if(!order||![0,1].includes(order.awayIndex)||order.homeIndex!==1-order.awayIndex)throw Error('Missing team orientation');
  const a=rows.find(x=>x.id===ref.away),b=rows.find(x=>x.id===ref.home);
  if(!a||!b)throw Error('Wrong '+provider+' team IDs');
  return [a,b][order.awayIndex]===a?[a,b]:[b,a];
}
function fromPeriods(rows,state,completed,expectedPeriods){
  const out=blank(state);
  const read=n=>pair(...rows.map(r=>r.periods.get(n)??null));
  if(completed>=1)out.h1=read(1);
  if(completed>=2)out.h2=read(2);
  if(state!=='FINAL')return out;
  out.ft=pair(...rows.map(r=>r.final));
  if(Number.isInteger(expectedPeriods)&&expectedPeriods>=2){
    const ot=Array.from({length:expectedPeriods-2},(_,i)=>read(i+3));
    if(ot.every(Boolean)){out.otPeriods=ot;out.ot=total(ot);}
    const unexpected=rows.some(r=>[...r.periods.keys()].some(n=>n>expectedPeriods));
    const sum=total([out.h1,out.h2,out.ot]);
    if(unexpected||(sum&&out.ft&&!eq(sum,out.ft))){out.h1=null;out.h2=null;out.ot=null;out.otPeriods=null;out.issue='INCONSISTENT_TOTAL';}
  }
  return out;
}
function liveScore(period,halftime,score,clock){
  if(!Number.isSafeInteger(period)||period<1)return null;
  const time=String(clock??'').trim();
  const valid=/^\d{1,2}:[0-5]\d(?:\.\d+)?$/.test(time)||/^[0-5]?\d(?:\.\d+)?$/.test(time);
  return {period,halftime,score,clock:!halftime&&valid?time:null};
}
export function normalizeEspn(event,match){
  requireMatch(match,'espn',event?.id);
  const c=event.competitions?.[0],status=c?.status??event.status??{},t=status.type??{};
  const final=t.completed===true&&t.state==='post'&&/^STATUS_FINAL(?:_|$)/.test(t.name??'');
  const live=t.state==='in';
  const period=Number(status.period),halftime=/HALFTIME/.test(t.name??'');
  const completed=final?period:live?Math.max(0,period-1,halftime?1:0):0;
  const rows=(c?.competitors??[]).map(x=>{
    const periods=new Map();
    for(const l of x.linescores??[]){const n=Number(l.period),v=point(l.value??l.displayValue);if(!Number.isInteger(n)||n<1)continue;periods.set(n,periods.has(n)?null:v);}
    return {id:String(x.team?.id??''),final:point(x.score),periods};
  });
  const aligned=align(rows,match,'espn');
  const out=fromPeriods(aligned,final?'FINAL':live?'LIVE':'UNCONFIRMED',completed,final?period:null);
  if(live)out.live=liveScore(period,halftime,pair(...aligned.map(row=>row.final)),status.displayClock);
  return out;
}
export function normalizeFox(data,match){
  const h=data?.header;requireMatch(match,'fox',h?.id);
  const final=h.eventStatus===3&&/^FINAL(?:\s|\/|$)/i.test(h.statusLine??'');
  const status=String(h.statusLine??'').trim().toUpperCase();
  const halftime=status==='HALF'||status.includes('HALFTIME');
  const live=h.eventStatus===1||halftime||/\b[12](?:ST|ND)\b/.test(status);
  const completed=final?Infinity:halftime||/\b2ND\b/.test(status)?1:0;
  const headerCols=data.linescore?.headers?.[0]?.columns??[];
  const cols=new Map();let otCount=0;
  for(const col of headerCols){const label=String(col.text??'').trim().toUpperCase();let n=null;
    if(['1','1H','H1'].includes(label))n=1;
    else if(['2','2H','H2'].includes(label))n=2;
    else {const m=label.match(/^(?:(\d+))?OT(?:([1-9]\d*))?$/);if(m){n=2+Number(m[1]??m[2]??1);otCount=Math.max(otCount,n-2);}}
    if(n!==null)cols.set(col.index,n);
  }
  const rows=[h.leftTeam,h.rightTeam].map(team=>{
    const id=team?.uri?.match(/^basketball\/cbk\/teams\/(\d+)$/)?.[1]??'';
    const matches=(data.linescore?.rows??[]).filter(r=>r.columns?.find(c=>c.index===0)?.text===team?.name);
    const periods=new Map();let lineTotal=null;
    if(matches.length===1)for(const cell of matches[0].columns){const n=cols.get(cell.index);if(n!==undefined)periods.set(n,periods.has(n)?null:point(cell.text));if(headerCols.some(c=>c.index===cell.index&&['T','F','TOTAL'].includes(String(c.text).toUpperCase())))lineTotal=point(cell.text);}
    const final=point(team?.score);
    if(lineTotal!==null&&final!==null&&lineTotal!==final)periods.clear();
    return {id,final,periods};
  });
  const declared=status.match(/\b(?:(\d+))?OT\b/);const n=declared?Number(declared[1]??1):otCount;
  return fromPeriods(align(rows,match,'fox'),final?'FINAL':live?'LIVE':'UNCONFIRMED',completed,final?2+Math.max(n,otCount):null);
}
// The next recorded play must corroborate the previous cumulative score before that play.
const nonScoring = new Set(['rebound','turnover','twopointmiss','threepointmiss','freethrowmiss','personalfoul','shootingfoul','offensivefoul','officialtimeout','timeout','opentip','jumpball','steal','block','substitution']);
const scoring = Object.freeze({twopointmade:2,threepointmade:3,freethrowmade:1});
function clockSeconds(value){
  const m=String(value??'').match(/^(\d{1,2}):(\d{2})$/);
  return m&&Number(m[2])<60?Number(m[1])*60+Number(m[2]):null;
}
function continuousBoundary(previous,next,match,duration){
  if(!previous||!next)return false;
  const a=pair(point(previous.away_points),point(previous.home_points));
  const b=pair(point(next.away_points),point(next.home_points));
  const end=clockSeconds(previous.clock),start=clockSeconds(next.clock);
  if(!a||!b||end===null||start===null||end>120||start>duration||start<duration-120||previous.sequence>=next.sequence)return false;
  if(nonScoring.has(next.event_type))return eq(a,b);
  if(!Object.hasOwn(scoring,next.event_type))return false;
  const side=next.attribution===match.kalshi.away?0:next.attribution===match.kalshi.home?1:-1;
  if(side<0)return false;
  b[side]-=scoring[next.event_type];
  return b[side]>=0&&eq(a,b);
}

export function normalizeKalshi(live,stats,match){
  requireMatch(match,'kalshi',live?.milestone_id);
  if(live.type!=='basketball_game')throw Error('Wrong milestone type');
  const d=live.details??{},n=Number(d.period);
  const ended=d.status==='closed'&&d.live_data_delayed!==true&&/^(?:0|00):00$/.test(d.period_remaining_time??'')&&Number.isInteger(n)&&n>=2;
  const final=ended&&d.result_pending!==true;
  const finalPending=ended&&!final;
  const active=['inprogress','in_progress','live','halftime'].includes(d.status)&&d.live_data_delayed!==true;
  const out=blank(final?'FINAL':finalPending?'FINAL_PENDING':active?'LIVE':'UNCONFIRMED');
  out.evidence={h1:null,h2:null,ot:null,ft:null};
  if(!ended&&!active)return out;
  const order=match.kalshiOrder;if(!order||![0,1].includes(order.awayIndex)||order.homeIndex!==1-order.awayIndex)throw Error('Missing Kalshi orientation');
  const orient=(a,b)=>{const p=pair(point(a),point(b));return p?[p[order.awayIndex],p[order.homeIndex]]:null;};
  const halftime=n===1&&d.status==='halftime';
  const liveH1Boundary=active&&d.status!=='halftime'&&d.result_pending!==true&&Number.isInteger(n)&&n>=2;
  if(active)out.live=liveScore(n,d.status==='halftime',orient(d.away_points,d.home_points),d.period_remaining_time);
  if(final){out.ft=orient(d.away_points,d.home_points);if(out.ft)out.evidence.ft='LIVE_DATA_FINAL';}
  if(final&&n===2){out.ot=[0,0];out.otPeriods=[];out.evidence.ot='NO_OVERTIME';}
  const periods=new Map();
  for(const p of stats?.pbp?.periods??[]){
    const number=p.period_number;
    if(!Number.isInteger(number)||number<1||p.period_type!==(number<=2?'half':'overtime')||periods.has(number)){out.issue='INVALID_PBP';return out;}
    const events=(p.events??[]).filter(x=>Number.isSafeInteger(x.sequence)&&orient(x.away_points,x.home_points)).sort((a,b)=>a.sequence-b.sequence);
    if(events.length)periods.set(number,{first:events[0],last:events.at(-1)});
  }
  const ends=new Map([[0,[0,0]]]), methods=new Map();
  for(let i=1;i<=(finalPending?1:n);i++){
    const p=periods.get(i);if(!p)continue;
    const last=orient(p.last.away_points,p.last.home_points),next=periods.get(i+1)?.first;
    const closed=final||i<n||halftime;
    if(!closed)continue;
    const boundary=/^(?:0|00):00$/.test(p.last.clock??'')||(next&&/^(?:20|5|05):00$/.test(next.clock??'')&&eq(last,orient(next.away_points,next.home_points)))||(final&&i===n&&eq(last,out.ft));
    if(boundary){ends.set(i,last);methods.set(i,'PBP_END');}
    else if(i<n&&(final||(i===1&&(liveH1Boundary||finalPending)))&&continuousBoundary(p.last,next,match,i===1?1200:300)){
      ends.set(i,last);
      methods.set(i,'PBP_CONTINUITY');
    }
  }
  if(final&&ends.has(n)&&!eq(ends.get(n),out.ft)){out.issue='PBP_FINAL_MISMATCH';return out;}
  const firstHalf=ends.get(1)??null;
  const halftimeScore=halftime&&d.result_pending!==true?(out.live?.score??null):null;
  if(firstHalf&&halftimeScore&&!eq(firstHalf,halftimeScore)){
    out.issue='HALFTIME_SCORE_MISMATCH';
    return out;
  }
  out.h1=firstHalf??halftimeScore;
  out.evidence.h1=firstHalf?methods.get(1):halftimeScore?'LIVE_DATA_HALFTIME':null;
  // The first half can be checked while Kalshi is confirming the final result.
  if(finalPending)return out;
  out.h2=sub(ends.get(2),out.h1);
  if(out.h2)out.evidence.h2=methods.get(1)==='PBP_CONTINUITY'||methods.get(2)==='PBP_CONTINUITY'?'PBP_CONTINUITY':'PBP_DIFFERENCE';
  if(final&&n>2){
    const regulation=ends.get(2);
    // A game that advances into overtime must be tied at regulation end.
    if(regulation&&regulation[0]===regulation[1]){
      out.ot=sub(out.ft,regulation);
      if(out.ot)out.evidence.ot=methods.get(2)==='PBP_CONTINUITY'?'PBP_CONTINUITY':'FINAL_MINUS_REGULATION';
      const ots=Array.from({length:n-2},(_,i)=>sub(ends.get(i+3),ends.get(i+2)));
      if(ots.every(Boolean)&&eq(total(ots),out.ot))out.otPeriods=ots;
    }else if(regulation){out.h2=null;out.evidence.h2=null;out.issue='REGULATION_NOT_TIED';}
  }
  if(final&&!out.h2&&out.h1&&out.ft&&out.ot&&!out.issue){
    const regulation=sub(out.ft,out.ot);
    out.h2=sub(regulation,out.h1);
    if(out.h2)out.evidence.h2='FINAL_MINUS_H1_AND_OT';
  }
  if(final&&out.ft&&out.h1&&!sub(out.ft,out.h1)){
    out.h1=null;out.h2=null;out.evidence.h1=null;out.evidence.h2=null;out.issue='H1_EXCEEDS_FINAL';
  }
  return out;
}
export function compareScores(sources){
  return Object.fromEntries(fields.map(k=>{const values=sources.map(s=>s?.[k]??null),known=values.filter(Boolean);const different=known.some(v=>!eq(v,known[0]));return [k,different?'MISMATCH':known.length===3&&values.length===3?'MATCH':'MISSING'];}));
}

/** Agreement labels are informational; never permission to publish. */
export function classifyVerification({espn,fox,kalshi}={}){
  return Object.fromEntries(fields.map(field=>{
    const a=espn?.[field]??null,b=fox?.[field]??null,c=kalshi?.[field]??null;
    const known=[a,b,c].filter(Boolean);
    if(known.some(v=>!eq(v,known[0])))return [field,'MISMATCH'];
    if(a&&b&&c)return [field,'TRIPLE_MATCH'];
    if(a&&b)return [field,'ESPN_FOX_MATCH'];
    return [field,'INSUFFICIENT'];
  }));
}
