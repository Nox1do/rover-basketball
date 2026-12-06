// Original CBB EF Score 0.0.18 styles and compact row, isolated IDs.
const UI_ID='rs-kalshi-cbb-ui';
const STYLE_ID='rs-kalshi-cbb-style';
const sourceNames={espn:'ESPN',fox:'FOX',kalshi:'Kalshi'};
const confirmationTime=new Intl.DateTimeFormat('es-DO',{
 timeZone:'America/New_York',dateStyle:'short',timeStyle:'medium'
});
    function escapeHtml(value) {
        return String(value ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    function installStyles() {
        if (document.getElementById(STYLE_ID)) {
            return;
        }

        const style = document.createElement("style");
        style.id = STYLE_ID;
        style.textContent = `
            #${UI_ID} {
                box-sizing: border-box;
                width: 100%;
                margin: 5px 0 7px 0;
                padding: 0;
                border: 0;
                background: transparent;
                color: #263238;
                font-family: Arial, Helvetica, sans-serif;
                font-size: 15px;
                line-height: 1.45;
            }

            #${UI_ID} * { box-sizing: border-box; }

            #resEditContainer .rs-kalshi-saved-difference,
            #rv2_editor .rs-kalshi-saved-difference {
                background-color: rgba(213, 40, 40, .24) !important;
                box-shadow: inset 0 0 0 1px rgba(213, 40, 40, .52);
            }

            #resEditContainer .rs-kalshi-saved-pending,
            #rv2_editor .rs-kalshi-saved-pending {
                background-color: rgba(236, 169, 21, .25) !important;
                box-shadow: inset 0 0 0 1px rgba(175, 118, 0, .55);
            }

            #${UI_ID} .rs-cbb-link-row {
                display: flex;
                align-items: stretch;
                gap: 5px;
                width: 100%;
                min-height: 34px;
            }

            #${UI_ID} .rs-cbb-label {
                flex: 0 0 90px;
                display: flex;
                flex-direction: column;
                justify-content: center;
                align-items: flex-start;
                padding: 0 3px;
                color: #006dcc;
                font-size: 14px;
                font-weight: 700;
                line-height: 1.2;
                text-transform: uppercase;
                white-space: nowrap;
            }

            #${UI_ID} .rs-cbb-label-mode {
                margin-top: 2px;
                color: #6b7785;
                font-size: 12px;
                font-weight: 700;
            }

            #${UI_ID} .rs-cbb-field {
                flex: 1 1 auto;
                min-width: 0;
                min-height: 34px;
                display: flex;
                align-items: center;
                padding: 4px 8px;
                border: 1px solid #66bb6a;
                background: #f7fff7;
                color: #263238;
                cursor: default;
                overflow: hidden;
                user-select: none;
            }

            #${UI_ID} .rs-cbb-field-main {
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
                font-size: 14px;
                font-weight: 600;
            }

            #${UI_ID} .rs-cbb-result-notice {
                display: none;
                flex: 0 0 auto;
                margin-left: auto;
                padding: 2px 7px;
                border-radius: 3px;
                white-space: nowrap;
                font-size: 13px;
                font-weight: 700;
                line-height: 1.35;
            }

            #${UI_ID} .rs-cbb-result-notice.is-loading {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                flex: 0 0 24px;
                width: 24px;
                height: 22px;
                padding: 0;
                background: transparent;
                color: #9675ce;
            }

            #${UI_ID} .rs-cbb-spinner {
                display: block;
                width: 16px;
                height: 16px;
                border: 2px solid rgba(150, 117, 206, .24);
                border-top-color: currentColor;
                border-radius: 50%;
                animation: rs-kalshi-spin .7s linear infinite;
            }

            @keyframes rs-kalshi-spin {
                to { transform: rotate(360deg); }
            }

            @media (prefers-reduced-motion: reduce) {
                #${UI_ID} .rs-cbb-spinner { animation: none; }
            }

            #${UI_ID} .rs-cbb-result-notice.is-live {
                display: inline-flex;
                background: #fff3cd;
                color: #7a5a00;
                border: 1px solid #e7c968;
            }

            #${UI_ID} .rs-cbb-result-notice.rs-cbb-live-score {
                gap: 5px;
                padding: 0;
                border: 0;
                background: transparent;
                color: #263238;
                font-size: 12px;
                font-variant-numeric: tabular-nums;
                line-height: 1.12;
            }

            #${UI_ID} .rs-cbb-live-period,
            #${UI_ID} .rs-cbb-live-total,
            #${UI_ID} .rs-cbb-live-clock {
                padding: 4px 5px;
                border-radius: 4px;
            }

            #${UI_ID} .rs-cbb-live-period { background: #fff3d7; color: #6e4109; }
            #${UI_ID} .rs-cbb-live-divider { opacity: .66; }
            #${UI_ID} .rs-cbb-live-extra { font-size: 11px; }
            #${UI_ID} .rs-cbb-live-total { background: #e3edf9; color: #14365c; font-size: 13px; }
            #${UI_ID} .rs-cbb-live-clock { background: #fff; color: #465d55; border: 1px solid #ceded5; }

            #${UI_ID} .rs-cbb-result-notice.is-waiting {
                display: inline-flex;
                background: #e8f3ff;
                color: #245b8d;
                border: 1px solid #a8ccec;
            }

            #${UI_ID} .rs-cbb-result-notice.is-final {
                display: inline-flex;
                background: #e8f5e9;
                color: #2e7d32;
                border: 1px solid #81c784;
            }

            #${UI_ID} .rs-cbb-result-notice.is-pre {
                display: inline-flex;
                background: #eef3f6;
                color: #546e7a;
                border: 1px solid #b0bec5;
            }

            #${UI_ID} .rs-cbb-result-notice.is-error {
                display: inline-flex;
                background: #fff1f0;
                color: #a12622;
                border: 1px solid #e6a09c;
            }

            #${UI_ID} .rs-cbb-order-notice {
                display: inline-flex;
                align-items: center;
                flex: 0 0 auto;
                padding: 2px 7px;
                border: 1px solid #e1a647;
                border-radius: 3px;
                background: #fff4dc;
                color: #8a5a00;
                font-family: Arial, Helvetica, sans-serif;
                font-size: 13px;
                font-weight: 700;
                line-height: 1.35;
                cursor: pointer;
            }

            #${UI_ID} .rs-cbb-order-notice[hidden] { display: none; }

            #${UI_ID} .rs-cbb-order-notice:hover {
                background: #ffe8b5;
                text-decoration: underline;
            }

            #${UI_ID} .rs-cbb-field {
                gap: 8px;
            }

            #${UI_ID} .rs-cbb-field-main {
                flex: 1 1 auto;
                min-width: 0;
            }

            #${UI_ID} .rs-cbb-field-loading {
                border-color: #f0ad4e;
                background: #fffdf5;
                color: #7a5a00;
            }

            #${UI_ID} .rs-cbb-field-manual {
                border-color: #5bc0de;
                background: #f5fcff;
            }

            #${UI_ID} .rs-cbb-field-disabled {
                border-color: #b0bec5;
                background: #f5f7f8;
                color: #607d8b;
            }

            #${UI_ID} .rs-cbb-field-error {
                border-color: #d9534f;
                background: #fff8f8;
                color: #9d2320;
            }

            #${UI_ID} .rs-cbb-icon-btn {
                flex: 0 0 36px;
                width: 36px;
                min-width: 36px;
                min-height: 34px;
                padding: 0;
                border: 0;
                border-radius: 0;
                color: #fff;
                font-family: Arial, Helvetica, sans-serif;
                font-size: 17px;
                font-weight: 700;
                line-height: 34px;
                text-align: center;
                cursor: pointer;
            }

            #${UI_ID} .rs-cbb-refresh {
                background: #9675ce;
            }

            #${UI_ID} .rs-cbb-edit {
                background: #03a9f3;
                font-size: 18px;
                font-weight: 700;
            }

            #${UI_ID} .rs-cbb-unlink {
                background: #f39a7a;
            }

            #${UI_ID} .rs-cbb-auto-btn {
                background: #5cb85c;
                font-size: 13px;
                font-weight: 700;
            }

            #${UI_ID} .rs-cbb-icon-btn:hover {
                filter: brightness(.94);
            }

            #${UI_ID} button:disabled,
            #${UI_ID} select:disabled,
            #${UI_ID} input:disabled {
                opacity: .55;
                cursor: wait;
            }

            #${UI_ID} .rs-cbb-manual-panel {
                margin: 6px 0 0 95px;
                padding: 7px;
                border: 1px solid #cfd8dc;
                background: #fff;
            }

            #${UI_ID} .rs-cbb-manual-title {
                margin-bottom: 5px;
                color: #455a64;
                font-size: 14px;
                font-weight: 700;
            }

            #${UI_ID} .rs-cbb-meta {
                color: #607d8b;
                font-size: 13px;
                line-height: 1.4;
                margin-top: 3px;
                word-break: break-word;
            }

            #${UI_ID} .rs-cbb-manual-preview {
                margin-top: 7px;
                padding: 7px 9px;
                border: 1px solid #d7e3e8;
                background: #f8fbfc;
                font-size: 14px;
                line-height: 1.45;
            }

            #${UI_ID} .rs-cbb-manual-preview strong {
                font-weight: 700;
            }

            #${UI_ID} .rs-cbb-manual-preview .rs-cbb-rover-line {
                color: #455a64;
            }

            #${UI_ID} .rs-cbb-manual-preview .rs-cbb-espn-line {
                margin-top: 3px;
                color: #286090;
                font-weight: 600;
            }

            #${UI_ID} .rs-cbb-manual-row {
                display: flex;
                gap: 5px;
                align-items: center;
                flex-wrap: wrap;
                margin-top: 5px;
            }

            #${UI_ID} .rs-cbb-manual-row select {
                flex: 1 1 430px;
                min-width: 220px;
                height: 34px;
                padding: 5px 8px;
                border: 1px solid #9fb3bf;
                background: #fff;
                font-family: Arial, Helvetica, sans-serif;
                font-size: 14px;
                font-weight: 500;
            }

            #${UI_ID} .rs-cbb-manual-row input {
                width: 170px;
                height: 34px;
                padding: 5px 8px;
                border: 1px solid #9fb3bf;
                font-family: Arial, Helvetica, sans-serif;
                font-size: 14px;
                font-weight: 500;
            }

            #${UI_ID} .rs-cbb-manual-row button {
                min-height: 34px;
                padding: 5px 10px;
                border: 1px solid #9fb3bf;
                background: #f7f9fa;
                color: #37474f;
                font-family: Arial, Helvetica, sans-serif;
                font-size: 14px;
                font-weight: 600;
                cursor: pointer;
            }

            #${UI_ID} .rs-cbb-manual-row .rs-cbb-primary {
                border-color: #5bc0de;
                background: #f3fbfe;
                color: #286090;
            }

            @media (max-width: 780px) {
                #${UI_ID} .rs-cbb-label {
                    flex-basis: 72px;
                }
                #${UI_ID} .rs-cbb-manual-panel {
                    margin-left: 77px;
                }
            }
        `;

        document.head.appendChild(style);
    }

const compactLinkRow=`
 <div class="rs-cbb-link-row">
  <div class="rs-cbb-label">CBB<span class="rs-cbb-label-mode"></span></div>
  <div class="rs-cbb-field">
   <span class="rs-cbb-field-main"></span>
   <button type="button" class="rs-cbb-order-notice" data-kalshi-action="open-espn" title="Orden HOME/AWAY invertido entre Rover y ESPN. Clic para abrir el evento en ESPN.">Orden invertido</button>
   <span class="rs-cbb-result-notice" data-role="result-notice"></span>
  </div>
  <button type="button" class="rs-cbb-icon-btn rs-cbb-refresh" data-kalshi-action="update-result" title="Actualizar campos con resultados verificados; no guarda">↻</button>
  <button type="button" class="rs-cbb-icon-btn rs-cbb-edit" data-kalshi-action="manual-search" title="Editar vínculo ESPN / FOX / Kalshi">✎</button>
  <button type="button" class="rs-cbb-icon-btn" data-role="link-action"></button>
 </div>
`;

export function createRoverUi(adapter,onClick){
const {getEditorContainer,getRoverViewKind,clean}=adapter;
    function findUiAnchor(roverEventId) {
        const container = getEditorContainer();

        if (!container) {
            return null;
        }

        const id = String(roverEventId || "");

        if (id) {
            for (const suffix of ["-Estado", "-Edited"]) {
                const control = container.querySelector(
                    `#${CSS.escape(id + suffix)}`
                );

                const table = control?.closest("table");

                if (table) {
                    return table.closest(".table-responsive") || table;
                }
            }

            const eventTable = [...container.querySelectorAll("table")]
                .find(table =>
                    clean(table.innerText).includes(`#${id}`)
                );

            if (eventTable) {
                return eventTable.closest(".table-responsive") || eventTable;
            }
        }

        return container.querySelector("table") || null;
    }


function root(){return document.getElementById(UI_ID);}
const markedFields=new Map(),lastConfirmed=new Map();
function clearSavedMarks(){
 for(const [field,{mark,original,title}] of markedFields){
  field.classList.remove(mark);
  if(field.getAttribute('title')===title){
   if(original===null)field.removeAttribute('title');
   else field.setAttribute('title',original);
  }
 }
 markedFields.clear();
}
function showSavedAudit(audit,checkedAt){
 clearSavedMarks();
 if(!audit)return;
 const container=getEditorContainer();
 for(const cell of audit.cells){
  const {id,half,saved,verified,sources,state}=cell;
  const previous=lastConfirmed.get(id);
  if(state==='match'||state==='difference'){
   lastConfirmed.delete(id);
   lastConfirmed.set(id,{value:verified,at:checkedAt});
   if(lastConfirmed.size>400)lastConfirmed.delete(lastConfirmed.keys().next().value);
  }
  const hadDifference=previous&&(saved===''||Number(saved)!==Number(previous.value));
  const pending=state==='disputed'||(state==='pending'&&hadDifference);
  if(state!=='difference'&&!pending)continue;
  const field=container?.querySelector('#'+CSS.escape(id));
  if(!field)continue;
  const mark=pending?'rs-kalshi-saved-pending':'rs-kalshi-saved-difference';
  const title=pending?[
   half+' · Pendiente de confirmar · Rover: '+(saved||'vacío'),
   Object.entries(sources).map(([name,value])=>sourceNames[name]+' '+(value??'sin dato válido')).join(' · '),
   previous?'Última confirmación: '+previous.value+' · '+confirmationTime.format(previous.at)+' ET':''
  ].filter(Boolean).join('\n'):half+' · Guardado: '+(saved||'vacío')+' · Verificado: '+verified;
  markedFields.set(field,{mark,original:field.getAttribute('title'),title});
  field.classList.add(mark);
  field.setAttribute('title',title);
 }
}
function remove(){clearSavedMarks();root()?.remove();}
function mount(rover){
 installStyles();
 const container=getEditorContainer();if(!container)return null;
 let el=root();
 if(!el||!container.contains(el)){
  el=document.createElement('div');
  el.id=UI_ID;
  el.innerHTML=compactLinkRow;
  el.addEventListener('click',onClick);
 }
 el.dataset.roverEventId=rover.roverEventId;el.dataset.roverView=getRoverViewKind();
 const anchor=findUiAnchor(rover.roverEventId);
 if(anchor?.parentNode){if(el.nextSibling!==anchor||el.parentNode!==anchor.parentNode)anchor.parentNode.insertBefore(el,anchor);}
 else if(!el.parentNode)container.appendChild(el);
 return el;
}
function renderLiveScore(badge,{half,afterH1,extra,score,clock}){
 const part=(role,text,tag='span')=>{
  const element=document.createElement(tag);
  element.className='rs-cbb-live-'+role;
  element.textContent=text;
  if(role==='divider')element.setAttribute('aria-hidden','true');
  return element;
 };
 const parts=[part('period','H1')];
 if(half)parts.push(part('half',half));
 if(afterH1)parts.push(part('divider','|'));
 if(extra)parts.push(part('extra',extra));
 parts.push(part('total',score,'strong'),part('clock',clock));
 badge.replaceChildren(parts[0]);
 for(const element of parts.slice(1))badge.append(' ',element);
 badge.classList.add('is-live','rs-cbb-live-score');
}

function render(rover,{mode='AUTO',message='',notice='',scoreboard=null,noticeClass='is-pre',fieldClass='',eventId='',reverse=false,busy=false,loading='',tooltip='',rightAction='unlink'}={}){
 const el=mount(rover);if(!el)return;
 el.querySelector('.rs-cbb-manual-panel')?.remove();
 const field=el.querySelector('.rs-cbb-field');
 const title=tooltip||'Kalshi · verificación de resultados';
 el.querySelector('.rs-cbb-label-mode').textContent=mode;
 field.className='rs-cbb-field'+(fieldClass?' '+fieldClass:'');
 field.title=title;
 field.querySelector('.rs-cbb-field-main').textContent=message||rover.away.roverName+' @ '+rover.home.roverName;

 const order=field.querySelector('.rs-cbb-order-notice');
 order.hidden=!reverse||!eventId;
 order.dataset.kalshiEspnEventId=eventId;
 const link=el.querySelector('[data-role="link-action"]');
 const auto=rightAction==='auto';
 link.className='rs-cbb-icon-btn '+(auto?'rs-cbb-auto-btn':'rs-cbb-unlink');
 link.dataset.kalshiAction=rightAction;
 link.textContent=auto?'AUTO':'×';
 link.title=auto?'Reactivar vínculo automático':'Desvincular / desactivar AUTO';

 const badge=field.querySelector('[data-role="result-notice"]');
 el.setAttribute('aria-busy',loading?'true':'false');
 badge.className='rs-cbb-result-notice';
 if(loading){
  badge.classList.add('is-loading');
  badge.setAttribute('role','status');
  badge.setAttribute('aria-label',loading);
  badge.title=loading;
  if(!badge.querySelector('.rs-cbb-spinner')){
   badge.textContent='';
   const spinner=document.createElement('span');
   spinner.className='rs-cbb-spinner';
   spinner.setAttribute('aria-hidden','true');
   badge.appendChild(spinner);
  }
 }else{
  badge.removeAttribute('role');
  badge.removeAttribute('aria-label');
  if(scoreboard)renderLiveScore(badge,scoreboard);
  else{
   badge.textContent=notice;
   if(notice)badge.classList.add(noticeClass);
  }
  badge.title=scoreboard||notice?title:'';
 }
 el.querySelectorAll('button').forEach(button=>{button.disabled=busy;});
}

function manual(rover,candidates){
 const el=mount(rover);if(!el)return;
 el.querySelector('.rs-cbb-manual-panel')?.remove();
 const panel=document.createElement('div');panel.className='rs-cbb-manual-panel';
 const options=candidates.length?candidates.map(e=>'<option value="'+escapeHtml(e.espn.id)+'">'+escapeHtml(rover.away.roverName+' @ '+rover.home.roverName+' — ESPN #'+e.espn.id)+'</option>').join(''):'<option value="">No se encontraron candidatos verificados</option>';
 panel.innerHTML='<div><strong>Vinculación manual</strong></div><div class="rs-cbb-meta">Eventos verificados de '+escapeHtml(rover.date)+'. MANUAL tiene prioridad hasta pulsar AUTO.</div><div class="rs-cbb-manual-row"><select data-role="manual-select">'+options+'</select><button class="rs-cbb-primary" data-kalshi-action="manual-save" '+(candidates.length?'':'disabled')+'>Vincular seleccionado</button></div><div class="rs-cbb-manual-preview" data-role="manual-preview">Solo se aceptan equipos y fecha coincidentes.</div><div class="rs-cbb-manual-row"><input data-role="manual-id" inputmode="numeric" placeholder="ESPN Event ID"><button data-kalshi-action="manual-id-save">Vincular ID</button><button data-kalshi-action="manual-cancel">Cancelar</button></div>';
 panel.querySelectorAll('button').forEach(b=>b.type='button');
 el.appendChild(panel);
}
return {root,remove,render,manual,showSavedAudit,clearSavedMarks};
}
