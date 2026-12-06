import {createTeamResolver} from './team-resolver.js';
import {createRoverAdapter} from './rover-adapter.js';
import {createRoverUi} from './rover-ui.js';
import {createBrowserService} from './browser-service.js';
import {logVerification,scoreText} from './verification-log.js';
import {buildResultPlan,applyResultPlan,inspectSavedHalves,isCompletedRoverResult} from './result-writer.js';

const resolver=createTeamResolver(__TEAM_MAP__);
console.info('[Kalshi '+__VERSION__+'] Team crosswalk ready: '+resolver.size);
const adapter=createRoverAdapter(__TEAM_NAMES__);
let historyStorage=null;
try{historyStorage=localStorage;}catch{}
const service=createBrowserService(resolver,undefined,{historyStorage});
const storageKey='rs-kalshi-cbb-overrides-v1';
let overrides={};
try{overrides=JSON.parse(localStorage.getItem(storageKey)||'{}')??{};}catch{}
const signature=r=>[r.view,r.roverEventId,r.date,r.away.roverCode,r.home.roverCode].join('|');
const getOverride=r=>Object.hasOwn(overrides,signature(r))?overrides[signature(r)]:null;
function setOverride(r,value){if(value)overrides[signature(r)]=value;else delete overrides[signature(r)];try{localStorage.setItem(storageKey,JSON.stringify(overrides));}catch{}}
let seq=0,lastKey='',current=null,selection='',filterSignature='',staleRows=[],searchRequested=false;
let prepared=null,opening=null;
const preparedTtlMs=5_000;
const startTimeFormat=new Intl.DateTimeFormat('es-DO',{
 timeZone:'America/New_York',hour:'numeric',minute:'2-digit',hour12:true
});
const ui=createRoverUi(adapter,onClick);
const filter=()=>[adapter.getContextSelect('CATEGORY')?.value,adapter.getContextSelect('LEAGUE')?.value,adapter.getDateInput()?.value].join('|');
function invalidate(){seq++;lastKey='';current=null;prepared=null;opening=null;ui.remove();}

function observeOpeningEditor(source){
 const trace=opening;
 if(trace&&trace.editorAt==null&&adapter.hasVisibleEditorFields(trace.id)){
  trace.editorAt=performance.now();
  trace.editorSource=source;
 }
}

function watchOpening(id){
 const trace={id,startedAt:performance.now()};
 opening=trace;
 // A page variable or a direct input property can change without notifying
 // MutationObserver. Check briefly during this selection as the page paints.
 function check(){
  if(opening!==trace||trace.confirmedAt!=null||performance.now()-trace.startedAt>2_000)return;
  observeOpeningEditor('fotograma');
  if(trace.editorAt!=null)sync('fotograma');
  if(opening===trace&&trace.confirmedAt==null)requestAnimationFrame(check);
 }
 requestAnimationFrame(check);
}

function render(r,options){
 ui.render(r,options);
 const trace=opening;
 if(trace?.id!==r.roverEventId||ui.root()?.dataset.roverEventId!==trace.id)return;
 const now=performance.now();
 trace.barAt??=now;
 if(options?.loading)return;
 const elapsed=(end,start=trace.startedAt)=>end==null||start==null?null:Math.round(end-start);
 console.info('[Kalshi] Apertura',JSON.stringify({
  version:__VERSION__,evento:trace.id,clic_editor_ms:elapsed(trace.editorAt),
  clic_barra_ms:elapsed(trace.barAt),editor_barra_ms:trace.editorAt==null?null:elapsed(trace.barAt,trace.editorAt),
  clic_identidad_ms:elapsed(trace.confirmedAt),clic_estado_ms:elapsed(now),
  deteccion_editor:trace.editorSource,confirmacion_identidad:trace.confirmedSource
 }));
 opening=null;
}
function mapped(r){
 return r?.date&&resolver.find('rover',r.away.roverCode)&&resolver.find('rover',r.home.roverCode);
}
function selected(){
 if(adapter.contextGate.dirty||!adapter.isCBBView())return null;
 const r=adapter.getCurrentRoverEvent();
 if(!r?.valid||!mapped(r))return null;
 if(selection&&selection!==r.roverEventId)return null;
 return r;
}
const still=(r,token)=>{const next=selected();return token===seq&&filter()===filterSignature&&next&&signature(next)===signature(r);};
function notice(r,row,reverse,write=null,audit=null){
 const s=row.scores,v=row.verification;
 const text=(f)=>scoreText(s.espn?.[f],reverse);
 const title=['ESPN','FOX','Kalshi'].map(p=>p+': '+['h1','h2','ot','ft'].map(f=>f.toUpperCase()+' '+scoreText(s[p.toLowerCase()]?.[f],reverse)).join(' | ')).concat(Object.entries(v).map(([f,x])=>f.toUpperCase()+': '+x),Object.entries(row.errors).map(([p,e])=>p+': '+e),[write?.ok?(write.changed?'Formulario actualizado. Falta guardar resultados.':'Rover ya tenía esos valores.'):'No se modificó Rover.',write&&!write.ok?'Bloqueo: '+write.reason:'']).join('\n');
 if(s.kalshi?.issue==='HALFTIME_SCORE_MISMATCH')return {notice:'Kalshi no coincide en H1',noticeClass:'is-error',tooltip:title};
 if(audit){
  const differences=[],pending=[],labels=[];
  for(const half of audit.halves){
   const cells=audit.cells.filter(cell=>cell.half===half);
   const waiting=cells.some(cell=>cell.state==='disputed'||cell.state==='pending');
   const changed=cells.some(cell=>cell.state==='difference');
   if(waiting)pending.push(half);
   if(changed)differences.push(half);
   labels.push(half+(waiting?' pendiente':changed?' por corregir':' verificado'));
  }
  const mismatch=Object.values(v).includes('MISMATCH');
  if(pending.length||differences.length||mismatch){
   const changes=audit.cells.filter(cell=>cell.state!=='match').map(cell=>{
    const team=cell.team==='T1'?r.away.roverName:r.home.roverName;
    return cell.half+' '+team+' · Rover '+(cell.saved||'vacío')+
     (cell.verified===null?' · Pendiente de confirmar':' · Verificado '+cell.verified);
   });
   const allPending=pending.length===audit.halves.length&&
    audit.cells.every(cell=>cell.state==='pending');
   const notice=mismatch&&allPending?'Fuentes no coinciden':pending.length||mismatch?
    [...labels,...(mismatch&&!pending.length?['Fuentes no coinciden']:[])].join(' · '):
    'Revisar '+differences.join(' y ')+(differences.length>1?' guardados':' guardado');
   return {notice,noticeClass:pending.length||mismatch?'is-waiting':'is-error',
    tooltip:[...changes,title].join('\n')};
  }
 }
 if(write?.reason==='ROVER_UNSAVED_HALVES')return {notice:'Cambios sin guardar · Revisar',noticeClass:'is-waiting',tooltip:title};
 if(write&&!write.ok&&['MISSING_OR_DUPLICATE_CONTROLS','INVALID_CONTROLS','WRITE_REJECTED','EDITOR_CHANGED_DURING_WRITE','ROVER_STATUS_BLOCKED','ROVER_ALREADY_FINAL','EVENT_CHANGED','TEAM_ID_MAPPING_FAILED'].includes(write.reason))return {notice:write.reason==='ROVER_ALREADY_FINAL'?'Rover ya está en final':'No se pudo llenar',noticeClass:'is-error',tooltip:title};
 if(Object.values(v).includes('MISMATCH'))return {notice:'Fuentes no coinciden',noticeClass:'is-error',tooltip:title};
 if(s.kalshi?.state==='FINAL_PENDING'){
  const notice=v.h1==='TRIPLE_MATCH'?'H1 '+text('h1')+' | Final pendiente':'Final pendiente · Kalshi';
  return {notice,noticeClass:'is-waiting',tooltip:title};
 }
 if(s.espn?.state==='FINAL'&&s.fox?.state==='FINAL'){
  if(s.kalshi?.state!=='FINAL'||v.ft!=='TRIPLE_MATCH')return {notice:'Esperando a Kalshi · Final',noticeClass:'is-waiting',tooltip:title};
  const complete=['h1','h2','ot','ft'].every(f=>['TRIPLE_MATCH','ESPN_FOX_MATCH'].includes(v[f]));
  if(!complete)return {notice:'Parciales incompletos',noticeClass:'is-waiting',tooltip:title};
  return {notice:'H1 '+text('h1')+' | Final '+text('ft'),noticeClass:'is-final',tooltip:title};
 }
 if(s.espn?.state==='FINAL'||s.fox?.state==='FINAL'||s.kalshi?.state==='FINAL')return {notice:'Esperando confirmación · Final',noticeClass:'is-waiting',tooltip:title};
 const espn=s.espn?.live;
 const kalshi=s.kalshi?.live;
 // Keep the clock and score from the same snapshot and phase.
 const samePhase=!espn||(kalshi?.period===espn.period&&kalshi.halftime===espn.halftime);
 const useKalshi=samePhase&&kalshi?.score&&(!espn?.score||(!espn.halftime&&!espn.clock&&kalshi.clock));
 const live=useKalshi?kalshi:espn;
 if(live?.score){
  const {period,halftime}=live;
  const afterH1=!halftime&&period>1;
  const half=halftime||afterH1?scoreText(s.espn?.h1??s.fox?.h1??s.kalshi?.h1??(halftime?live.score:null),reverse):'';
  const extra=afterH1&&period>2?(period===3?'OT':'OT'+(period-2)):'';
  const scoreboard={half,afterH1,extra,score:scoreText(live.score,reverse),clock:halftime?'Halftime':live.clock??'—'};
  return {scoreboard,tooltip:(useKalshi?'Kalshi':'ESPN')+' · Marcador en curso\n'+title};
 }
 if(s.espn?.h1&&s.fox?.h1)return {notice:'H1 '+text('h1'),noticeClass:'is-live',tooltip:title};
 if(Object.values(s).some(x=>x?.state==='LIVE'))return {notice:'Marcador en vivo por confirmar',noticeClass:'is-live',tooltip:title};
 if(row.scheduled){
  const time=Date.parse(row.scheduledTime);
  return {notice:Number.isFinite(time)?'Inicio '+startTimeFormat.format(time)+' ET':'Hora de inicio por confirmar',noticeClass:'is-pre',tooltip:title};
 }
 return {notice:Object.keys(row.errors).length?'Fuente no disponible':'Estado sin confirmar',noticeClass:'is-pre',tooltip:title};
}
function linkedEvents(candidates,override){
 return override?.mode==='manual'?candidates.filter(event=>event.espn.id===override.id):candidates;
}
function preparationFor(r,event){
 return prepared?.key===signature(r)&&prepared.event===event?prepared:null;
}
function isRecent(entry){
 const age=Date.now()-entry.started;
 return age>=0&&age<=preparedTtlMs;
}
function prepare(r,event){
 const previous=preparationFor(r,event);
 if(previous&&(!previous.row||isRecent(previous)))return previous;
 const entry={key:signature(r),event,started:Date.now(),row:null};
 entry.promise=service.scores(event,{fresh:true}).then(row=>{
  entry.row=row;
  return row;
 },error=>{
  if(prepared===entry)prepared=null;
  throw error;
 });
 prepared=entry;
 return entry;
}
function prewarmRow(row){
 if(adapter.contextGate.dirty||!adapter.isCBBView()||filter()!==filterSignature)return;
 const r=adapter.parseRoverRow(row);
 if(!r?.validIdentity||!mapped(r)||getOverride(r)?.mode==='disabled')return;
 const token=seq,context=filter(),day=service.peekDay(r.date);
 const start=snapshot=>{
  if(token!==seq||context!==filter()||adapter.contextGate.dirty||
     (selection||adapter.getEditorEventId())!==r.roverEventId)return;
  const list=linkedEvents(service.candidates(snapshot,r),getOverride(r));
  if(list.length===1&&getOverride(r)?.mode!=='disabled')void prepare(r,list[0]).promise.catch(()=>{});
 };
 if(day)start(day);
 else void service.daily(r.date).then(start).catch(()=>{});
}
async function refresh(r,{manual=false,apply=false}={}){
 const token=++seq,ov=getOverride(r),mode=ov?.mode==='manual'?'MANUAL':'AUTO',started=performance.now();
 if(ov?.mode==='disabled'){ui.clearSavedMarks();render(r,{mode:'OFF',fieldClass:'rs-cbb-field-disabled',notice:'AUTO desactivado',rightAction:'auto'});return;}
 const warm=current&&signature(current.rover)===signature(r)?current.snapshot:service.peekDay(r.date);
 if(!warm)render(r,{mode,fieldClass:'rs-cbb-field-loading',loading:'Vinculando evento',busy:true});
 try{
  const snapshot=warm??await service.daily(r.date);
  if(!still(r,token))return;
  const candidates=service.candidates(snapshot,r);
  current={snapshot,candidates,rover:r};
  if(manual){ui.clearSavedMarks();render(r,{mode,fieldClass:'rs-cbb-field-manual',notice:'Vinculación manual'});ui.manual(r,candidates);return;}
  const list=linkedEvents(candidates,ov);
  if(list.length!==1){ui.clearSavedMarks();render(r,{mode,fieldClass:'rs-cbb-field-error',notice:list.length?'Partido ambiguo':'Sin vínculo automático'});return;}
  const event=list[0],reverse=event.rover.away!==r.away.roverCode;
  const label=r.away.roverName+' @ '+r.home.roverName+' — ESPN #'+event.espn.id;
  const base={mode,message:label,eventId:event.espn.id,reverse,fieldClass:mode==='MANUAL'?'rs-cbb-field-manual':''};
  let pending,requestMode;
  if(apply){
   const status=adapter.getEditorContainer()?.querySelector('#'+CSS.escape(r.roverEventId+'-Estado'))?.value;
   const checkSaved=isCompletedRoverResult(status);
   const entry=checkSaved?null:preparationFor(r,event);
   prepared=null;
   if(entry&&!entry.row){
    pending=entry.promise;
    requestMode='preparación en curso';
   }else if(entry&&isRecent(entry)&&!Object.keys(entry.row.errors).length&&buildResultPlan(r,entry.row).ok){
    pending=entry.promise;
    requestMode='preparado';
   }else{
    pending=service.scores(event,{fresh:true});
    requestMode=checkSaved?'verificación guardada':'consulta nueva';
   }
  }else{
   const entry=prepare(r,event);
   pending=entry.promise;
   requestMode=entry.row?'preparado':'preparando';
  }
  if(requestMode!=='preparado'){
   render(r,{...base,loading:apply?'Actualizando resultado':'Consultando marcadores',busy:apply,tooltip:'Vínculo verificado por IDs. Consulta de marcadores en curso.'});
  }
  const row=await pending;
  if(!still(r,token))return;
  const plan=buildResultPlan(r,row);
  const audit=inspectSavedHalves(adapter,r,row);
  const write=apply?(plan.ok?applyResultPlan(adapter,plan,()=>still(r,token)):plan):null;
  if(!still(r,token))return;
  if(audit){
   const checkedAt=new Date();
   ui.showSavedAudit(audit,checkedAt);
   const differences=audit.cells.filter(cell=>cell.state==='difference')
    .map(({id,half,team,saved,verified})=>({id,half,team,saved,verified}));
   const pending=audit.cells.filter(cell=>cell.state==='disputed'||cell.state==='pending');
   const entry={version:__VERSION__,evento:r.roverEventId,fecha:checkedAt.toISOString(),origen:apply?'botón':'carga',
    estado:audit.status==='2'?'H1 completado':'Finalizado',revisados:audit.halves,diferencias:differences,pendientes:pending};
   if(differences.length)console.warn('[Kalshi] Diferencia guardada',JSON.stringify(entry));
   else if(pending.length)console.info('[Kalshi] Parciales pendientes',JSON.stringify(entry));
   else console.info('[Kalshi] Parciales guardados verificados',JSON.stringify(entry));
  }else{
   ui.clearSavedMarks();
  }
  render(r,{...base,...notice(r,row,reverse,write,audit)});
  console.info('[Kalshi] Latencia',JSON.stringify({version:__VERSION__,...row.timing,requestMode,uiMs:Math.round(performance.now()-started)}));
  const settlement=await service.settlement(event,{fresh:apply});
  if(still(r,token))logVerification(r,row,reverse,plan,write,audit,settlement);
 }catch(e){
  if(still(r,token)){
   ui.clearSavedMarks();
   render(r,{mode,fieldClass:'rs-cbb-field-error',notice:'No se pudo comparar',noticeClass:'is-error',tooltip:String(e)});
  }
 }
}
async function onClick(e){
 const button=e.target.closest('[data-kalshi-action]');
 if(!button)return;
 e.preventDefault();e.stopPropagation();
 const r=selected();if(!r||ui.root()?.dataset.roverEventId!==r.roverEventId)return;
 const action=button.dataset.kalshiAction;
 if(action==='open-espn'){const id=button.dataset.kalshiEspnEventId;if(/^\d+$/.test(id))window.open('https://www.espn.com/mens-college-basketball/game/_/gameId/'+id,'_blank','noopener,noreferrer');return;}
 if(action==='update-result'){await refresh(r,{apply:true});return;}
 if(action==='unlink'){prepared=null;setOverride(r,{mode:'disabled'});await refresh(r);return;}
 if(action==='auto'){setOverride(r,null);await refresh(r);return;}
 if(action==='manual-search'){await refresh(r,{manual:true});return;}
 if(action==='manual-cancel'){ui.root()?.querySelector('.rs-cbb-manual-panel')?.remove();return;}
 if(action==='manual-save'||action==='manual-id-save'){
  const input=ui.root()?.querySelector(action==='manual-save'?'[data-role="manual-select"]':'[data-role="manual-id"]');
  const id=input?.value.trim(),matches=current?.candidates?.filter(x=>x.espn.id===id)??[];
  if(!current||signature(current.rover)!==signature(r)||matches.length!==1){const p=ui.root()?.querySelector('[data-role="manual-preview"]');if(p)p.textContent='ID no verificado para estos equipos y fecha.';return;}
  prepared=null;setOverride(r,{mode:'manual',id});await refresh(r);
 }
}
let preloadKey='';
function preload(force=false){
 const day=adapter.getIsoDate();if(!adapter.isCBBView()||!day)return;
 const key=filter();if(!force&&preloadKey===key)return;preloadKey=key;
 service.daily(day,{fresh:force}).catch(e=>{if(preloadKey===key)preloadKey='';console.warn('[Kalshi] Cartelera',String(e));});
}
function sync(source='intervalo'){
 const f=filter();
 if(filterSignature&&f!==filterSignature){adapter.contextGate.dirty=true;searchRequested=false;staleRows=adapter.getEventRows();invalidate();}
 filterSignature=f;
 if(!adapter.contextGate.dirty)preload();
 if(adapter.contextGate.dirty&&searchRequested){
  const rows=adapter.getEventRows();
  if(rows.length&&rows.some((row,i)=>row!==staleRows[i])){adapter.contextGate.dirty=false;selection='';preload();}
 }
 observeOpeningEditor(source);
 const r=selected();
 if(!r){
  if(lastKey)invalidate();
  const rendered=!adapter.contextGate.dirty&&adapter.isCBBView()?adapter.getRenderedRoverEvent(selection):null;
  if(!mapped(rendered)||(selection&&selection!==rendered.roverEventId)){
   ui.remove();
   return;
  }
  if(ui.root()?.dataset.roverEventId!==rendered.roverEventId){
   render(rendered,{fieldClass:'rs-cbb-field-loading',loading:'Vinculando evento',busy:true});
  }
  return;
 }
 if(opening?.id===r.roverEventId&&opening.confirmedAt==null){
  opening.confirmedAt=performance.now();
  opening.confirmedSource=source;
 }
 const key=signature(r);
 if(lastKey!==key||!ui.root()){lastKey=key;refresh(r);}
}
document.addEventListener('click',e=>{
 const row=e.target.closest('tr[tkt],tr.rv2-event-row');
 if(row&&adapter.getEventListRoot()?.contains(row)){
  const id=adapter.parseEventIdFromRow(row);
  if(id&&(selection||adapter.getEditorEventId())!==id&&
     !adapter.contextGate.dirty&&adapter.isCBBView()&&filter()===filterSignature){
   selection=id;
   invalidate();
   watchOpening(id);
  }
  if(id)prewarmRow(row);
 }
 const control=e.target.closest('button,input[type="button"],input[type="submit"],a');
 if(control&&!adapter.getEditorContainer()?.contains(control)&&(control.id==='rv2_searchBtn'||/^(SEARCH|BUSCAR)$/i.test((control.value||control.textContent||'').trim()))){searchRequested=true;selection='';invalidate();preload(true);}
},true);
document.addEventListener('change',()=>sync('cambio'),true);

// Rover replaces the editor asynchronously after a row click. Observe its
// markup so the toolbar can mount before the next periodic identity check.
const roverPanels='#resEditContainer,#rv2_editor,#tablaEventos,#rv2_listContainer';
const observer=new MutationObserver(records=>{
 const bar=ui.root();
 const relevant=records.some(record=>{
  const target=record.target;
  if(bar?.contains(target))return false;
  if(record.type==='attributes'){
   return target.matches('input[name="evento[]"],tr.rv2-event-row')&&target.closest(roverPanels);
  }
  if(target.closest?.(roverPanels))return true;
  return [...record.addedNodes,...record.removedNodes]
   .some(node=>node.matches?.(roverPanels)||node.querySelector?.(roverPanels));
 });
 if(relevant)sync('mutación');
});
observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','value']});
setInterval(sync,250);
sync('inicio');
