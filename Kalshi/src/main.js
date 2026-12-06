import {createTeamResolver} from './team-resolver.js';
import {createRoverAdapter} from './rover-adapter.js';
import {createRoverUi} from './rover-ui.js';
import {createBrowserService} from './browser-service.js';
import {buildResultPlan,applyResultPlan} from './result-writer.js';

const resolver=createTeamResolver(__TEAM_MAP__);
console.info('[Kalshi '+__VERSION__+'] Team crosswalk ready: '+resolver.size);
const adapter=createRoverAdapter(__TEAM_NAMES__);
const service=createBrowserService(resolver);
const storageKey='rs-kalshi-cbb-overrides-v1';
let overrides={};
try{overrides=JSON.parse(localStorage.getItem(storageKey)||'{}')??{};}catch{}
const signature=r=>[r.view,r.roverEventId,r.date,r.away.roverCode,r.home.roverCode].join('|');
const getOverride=r=>Object.hasOwn(overrides,signature(r))?overrides[signature(r)]:null;
function setOverride(r,value){if(value)overrides[signature(r)]=value;else delete overrides[signature(r)];try{localStorage.setItem(storageKey,JSON.stringify(overrides));}catch{}}
let seq=0,lastKey='',current=null,selection='',filterSignature='',staleRows=[],searchRequested=false;
const ui=createRoverUi(adapter,onClick);
const filter=()=>[adapter.getContextSelect('CATEGORY')?.value,adapter.getContextSelect('LEAGUE')?.value,adapter.getDateInput()?.value].join('|');
function invalidate(){seq++;lastKey='';current=null;ui.remove();}
function selected(){
 if(adapter.contextGate.dirty||!adapter.isCBBView())return null;
 const r=adapter.getCurrentRoverEvent();
 if(!r?.valid||!r.date||!resolver.find('rover',r.away.roverCode)||!resolver.find('rover',r.home.roverCode))return null;
 if(selection&&selection!==r.roverEventId)return null;
 return r;
}
const still=(r,token)=>{const next=selected();return token===seq&&filter()===filterSignature&&next&&signature(next)===signature(r);};
const scoreText=(v,reverse)=>Array.isArray(v)?(reverse?[v[1],v[0]]:v).join('-'):'—';
function notice(row,reverse,write=null){
 const s=row.scores,v=row.verification;
 const text=(f)=>scoreText(s.espn?.[f],reverse);
 const title=['ESPN','FOX','Kalshi'].map(p=>p+': '+['h1','h2','ot','ft'].map(f=>f.toUpperCase()+' '+scoreText(s[p.toLowerCase()]?.[f],reverse)).join(' | ')).concat(Object.entries(v).map(([f,x])=>f.toUpperCase()+': '+x),Object.entries(row.errors).map(([p,e])=>p+': '+e),[write?.ok?(write.changed?'Formulario actualizado; falta Guardar Resultados.':'Rover ya tenía esos valores.'):'No se modificó Rover.',write&&!write.ok?'Bloqueo: '+write.reason:'']).join('\n');
 if(write&&!write.ok&&['MISSING_OR_DUPLICATE_CONTROLS','INVALID_CONTROLS','WRITE_REJECTED','EDITOR_CHANGED_DURING_WRITE','ROVER_STATUS_BLOCKED','ROVER_ALREADY_FINAL','EVENT_CHANGED','TEAM_ID_MAPPING_FAILED'].includes(write.reason))return {notice:write.reason==='ROVER_ALREADY_FINAL'?'Rover ya está en final':'No se pudo llenar',noticeClass:'is-error',tooltip:title};
 if(Object.values(v).includes('MISMATCH'))return {notice:'Fuentes no coinciden',noticeClass:'is-error',fieldClass:'rs-cbb-field-error',tooltip:title};
 if(s.espn?.state==='FINAL'&&s.fox?.state==='FINAL'){
  if(s.kalshi?.state!=='FINAL'||v.ft!=='TRIPLE_MATCH')return {notice:'Esperando a Kalshi · Final',noticeClass:'is-waiting',tooltip:title};
  const complete=['h1','h2','ot','ft'].every(f=>['TRIPLE_MATCH','ESPN_FOX_MATCH'].includes(v[f]));
  if(!complete)return {notice:'Parciales incompletos',noticeClass:'is-waiting',tooltip:title};
  return {notice:'H1 '+text('h1')+' | Final '+text('ft'),noticeClass:'is-final',tooltip:title};
 }
 if(s.espn?.state==='FINAL'||s.fox?.state==='FINAL'||s.kalshi?.state==='FINAL')return {notice:'Esperando confirmación · Final',noticeClass:'is-waiting',tooltip:title};
 if(s.espn?.h1&&s.fox?.h1)return {notice:'H1 '+text('h1'),noticeClass:'is-live',tooltip:title};
 if(Object.values(s).some(x=>x?.state==='LIVE'))return {notice:'EN VIVO',noticeClass:'is-live',tooltip:title};
 return {notice:Object.keys(row.errors).length?'Fuente no disponible':'No iniciado',noticeClass:'is-pre',tooltip:title};
}
async function refresh(r,{fresh=false,manual=false,apply=false}={}){
 const token=++seq,ov=getOverride(r),mode=ov?.mode==='manual'?'MANUAL':'AUTO',started=performance.now();
 if(ov?.mode==='disabled'){ui.render(r,{mode:'OFF',fieldClass:'rs-cbb-field-disabled',notice:'AUTO desactivado',rightAction:'auto'});return;}
 const warm=current&&signature(current.rover)===signature(r)?current.snapshot:service.peekDay(r.date);
 if(!warm)ui.render(r,{mode,fieldClass:'rs-cbb-field-loading',notice:'Vinculando evento…',busy:true});
 try{
  const snapshot=warm??await service.daily(r.date);
  if(!still(r,token))return;
  const candidates=service.candidates(snapshot,r);
  current={snapshot,candidates,rover:r};
  if(manual){ui.render(r,{mode,fieldClass:'rs-cbb-field-manual',notice:'Vinculación manual'});ui.manual(r,candidates);return;}
  const list=ov?.mode==='manual'?candidates.filter(e=>e.espn.id===ov.id):candidates;
  if(list.length!==1){ui.render(r,{mode,fieldClass:'rs-cbb-field-error',notice:list.length?'Partido ambiguo':'Sin vínculo automático'});return;}
  const event=list[0],reverse=event.rover.away!==r.away.roverCode;
  const label=r.away.roverName+' @ '+r.home.roverName+' — ESPN #'+event.espn.id;
  const base={mode,message:label,eventId:event.espn.id,reverse,fieldClass:mode==='MANUAL'?'rs-cbb-field-manual':''};
  const cached=service.peekScore(event);
  if(!apply&&cached){ui.render(r,{...base,...notice(cached,reverse)});console.info('[Kalshi] Vínculo/caché',r.roverEventId,Math.round(performance.now()-started)+' ms');return;}
  // The link is visible immediately; only explicit writes disable controls.
  ui.render(r,{...base,notice:apply?'Actualizando resultado…':'Vinculado',noticeClass:'is-pre',busy:apply,tooltip:cached?'Vista anterior disponible; actualización fresca en curso.':'Vínculo verificado por IDs. Consulta de marcadores en curso.'});
  const row=await service.scores(event,{fresh:apply});
  if(!still(r,token))return;
  let write=null;
  if(apply){const plan=buildResultPlan(r,row);write=plan.ok?applyResultPlan(adapter,plan,()=>still(r,token)):plan;}
  if(!still(r,token))return;
  ui.render(r,{...base,...notice(row,reverse,write)});
  console.info('[Kalshi] Latencia',JSON.stringify({...row.timing,uiMs:Math.round(performance.now()-started)}));
  console.info('[Kalshi] Verificación',r.roverEventId,row,write);
 }catch(e){
  if(still(r,token))ui.render(r,{mode,fieldClass:'rs-cbb-field-error',notice:'No se pudo comparar',noticeClass:'is-error',tooltip:String(e)});
 }
}
async function onClick(e){
 const button=e.target.closest('[data-kalshi-action]');
 if(!button)return;
 e.preventDefault();e.stopPropagation();
 const r=selected();if(!r||ui.root()?.dataset.roverEventId!==r.roverEventId)return;
 const action=button.dataset.kalshiAction;
 if(action==='open-espn'){const id=button.dataset.kalshiEspnEventId;if(/^\d+$/.test(id))window.open('https://www.espn.com/mens-college-basketball/game/_/gameId/'+id,'_blank','noopener,noreferrer');return;}
 if(action==='update-result'){await refresh(r,{fresh:true,apply:true});return;}
 if(action==='unlink'){setOverride(r,{mode:'disabled'});await refresh(r);return;}
 if(action==='auto'){setOverride(r,null);await refresh(r,{fresh:true});return;}
 if(action==='manual-search'){await refresh(r,{manual:true});return;}
 if(action==='manual-cancel'){ui.root()?.querySelector('.rs-cbb-manual-panel')?.remove();return;}
 if(action==='manual-save'||action==='manual-id-save'){
  const input=ui.root()?.querySelector(action==='manual-save'?'[data-role="manual-select"]':'[data-role="manual-id"]');
  const id=input?.value.trim(),matches=current?.candidates?.filter(x=>x.espn.id===id)??[];
  if(!current||signature(current.rover)!==signature(r)||matches.length!==1){const p=ui.root()?.querySelector('[data-role="manual-preview"]');if(p)p.textContent='ID no verificado para estos equipos y fecha.';return;}
  setOverride(r,{mode:'manual',id});await refresh(r);
 }
}
let preloadKey='';
function preload(force=false){
 const day=adapter.getIsoDate();if(!adapter.isCBBView()||!day)return;
 const key=filter();if(!force&&preloadKey===key)return;preloadKey=key;
 service.daily(day,{fresh:force}).catch(e=>{if(preloadKey===key)preloadKey='';console.warn('[Kalshi] Cartelera',String(e));});
}
function sync(){
 const f=filter();
 if(filterSignature&&f!==filterSignature){adapter.contextGate.dirty=true;searchRequested=false;staleRows=adapter.getEventRows();invalidate();}
 filterSignature=f;
 if(!adapter.contextGate.dirty)preload();
 if(adapter.contextGate.dirty&&searchRequested){
  const rows=adapter.getEventRows();
  if(rows.length&&rows.some((row,i)=>row!==staleRows[i])){adapter.contextGate.dirty=false;selection='';preload();}
 }
 const r=selected();
 if(!r){if(lastKey||ui.root())invalidate();return;}
 const key=signature(r);
 if(lastKey!==key||!ui.root()){lastKey=key;refresh(r);}
}
document.addEventListener('click',e=>{
 const row=e.target.closest('tr[tkt],tr.rv2-event-row');
 if(row&&adapter.getEventListRoot()?.contains(row)){
  const id=adapter.parseEventIdFromRow(row);
  if(id&&id!==adapter.getEditorEventId()){selection=id;invalidate();}
 }
 const control=e.target.closest('button,input[type="button"],input[type="submit"],a');
 if(control&&!adapter.getEditorContainer()?.contains(control)&&(control.id==='rv2_searchBtn'||/^(SEARCH|BUSCAR)$/i.test((control.value||control.textContent||'').trim()))){searchRequested=true;selection='';invalidate();preload(true);}
},true);
document.addEventListener('change',()=>sync(),true);
setInterval(sync,250);
sync();
