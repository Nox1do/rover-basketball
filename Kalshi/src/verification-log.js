const sourceNames={espn:'ESPN',fox:'FOX',kalshi:'Kalshi'};
const fields={h1:'H1',h2:'H2',ot:'OT',ft:'Final'};
const sourceStates={LIVE:'En vivo',FINAL:'Final confirmado',FINAL_PENDING:'Final pendiente',UNCONFIRMED:'Sin confirmar'};
const scoreIssues={
 INVALID_PBP:'Jugadas incompletas o inválidas.',
 INCONSISTENT_TOTAL:'Los parciales no suman el marcador final.',
 HALFTIME_SCORE_MISMATCH:'El marcador al descanso y las jugadas de H1 difieren.',
 PBP_FINAL_MISMATCH:'El marcador de las jugadas difiere del final.',
 REGULATION_NOT_TIED:'El marcador de tiempo regular difiere del empate requerido para OT.',
 H1_EXCEEDS_FINAL:'El parcial de H1 supera el marcador final.'
};
const blockedReasons={
 INVALID_SCORE:'Hay un marcador inválido.',
 EVENT_CHANGED:'Cambió el partido seleccionado.',
 TEAM_ID_MAPPING_FAILED:'Las identidades de los equipos no coinciden.',
 MISSING_OR_DUPLICATE_CONTROLS:'Faltan campos únicos en el formulario de Rover.',
 INVALID_CONTROLS:'Rover no permite editar los campos requeridos.',
 WRITE_REJECTED:'Rover rechazó la actualización del formulario.',
 EDITOR_CHANGED_DURING_WRITE:'El formulario cambió durante la actualización.',
 ROVER_STATUS_BLOCKED:'El estado del partido en Rover impide llenar el formulario.',
 ROVER_ALREADY_FINAL:'Rover ya tiene el partido como finalizado.',
 ROVER_UNSAVED_HALVES:'Revisa los cambios sin guardar en los parciales.'
};

export function scoreText(pair,reverse){
 return Array.isArray(pair)?(reverse?[pair[1],pair[0]]:pair).join('-'):'—';
}

function waiting(row,reason){
 const {scores,verification}=row;
 if(reason==='WAITING_FINAL'){
  const pending=Object.keys(sourceNames).filter(key=>scores[key]?.state!=='FINAL'||!scores[key].ft);
  return 'Falta confirmar el marcador final en '+(pending.map(key=>sourceNames[key]).join(', ')||'las tres fuentes')+'.';
 }
 if(reason==='WAITING_H1'){
  if(row.scheduled)return 'El partido aún no ha comenzado.';
  const pending=Object.keys(sourceNames).filter(key=>scores[key]?.state!=='LIVE'||(key!=='kalshi'&&!scores[key].h1));
  return pending.length?'Falta confirmar el H1 en '+pending.map(key=>sourceNames[key]).join(', ')+'.':'ESPN y FOX deben coincidir en H1.';
 }
 if(reason==='INCOMPLETE_FINAL'){
  const missing=['espn','fox'].flatMap(key=>Object.entries(fields).filter(([field])=>!scores[key]?.[field]).map(([,label])=>sourceNames[key]+' '+label));
  return missing.length?'Faltan datos del final: '+missing.join(', ')+'.':'ESPN y FOX deben tener parciales completos y consistentes.';
 }
 if(reason==='SOURCE_UNAVAILABLE_OR_INVALID'){
  const pending=Object.keys(sourceNames).filter(key=>!scores[key]||scores[key].issue);
  return 'Falta una respuesta válida de '+pending.map(key=>sourceNames[key]).join(', ')+'.';
 }
 if(reason==='MISMATCH'){
  const differences=Object.entries(fields).filter(([key])=>verification[key]==='MISMATCH').map(([,label])=>label);
  return 'Las fuentes difieren'+(differences.length?' en '+differences.join(', '):'')+'. Revisa los marcadores.';
 }
 return '';
}

function roverRow(row,plan,write){
 const {ok,reason,savedHalves}=write??plan;
 const phase=plan.phase==='FINAL'?'el final':'el H1';
 if(ok){
  if(!write)return {Estado:'Listo para llenar',Detalle:'Pulsa actualizar para llenar '+phase+'.'};
  if(write.changed)return {Estado:'Formulario llenado',Detalle:'Pulsa Guardar Resultados para guardar '+phase+'.'};
  return {Estado:'Ya coincide',Detalle:'Rover ya muestra los valores verificados.'};
 }
 const wait=waiting(row,reason);
 if(wait)return {Estado:reason==='MISMATCH'?'Bloqueado':'En espera',Detalle:wait};
 if(reason==='ROVER_SAVED_HALVES_MISMATCH'){
  const halves=[...new Set(savedHalves?.differences?.map(change=>change.half))];
  return {Estado:'Bloqueado',Detalle:'El marcador guardado difiere. Revisa '+halves.join(' y ')+'.'};
 }
 return {Estado:'Bloqueado',Detalle:blockedReasons[reason]??('Motivo: '+reason)};
}

export function logVerification(rover,row,reverse,plan,write){
 const sources=Object.entries(sourceNames).map(([key,name])=>{
  const score=row.scores[key];
  const error=row.errors[key];
  const status=error?'Error de consulta':score?.issue?'Datos inconsistentes':!score?'Sin datos':
   score.live?.halftime?'Halftime':key==='espn'&&row.scheduled?'Programado':sourceStates[score.state]??'Sin confirmar';
  const origin=row.sourceStatus?.[key];
  const notes=[origin&&'API: '+origin,error,score?.issue&&(scoreIssues[score.issue]??score.issue),
   key==='kalshi'&&row.errors.kalshiPbp&&'Jugadas: '+row.errors.kalshiPbp];
  return {Fuente:name,Estado:status,H1:scoreText(score?.h1,reverse),H2:scoreText(score?.h2,reverse),
   OT:scoreText(score?.ot,reverse),Final:scoreText(score?.ft,reverse),Detalle:notes.filter(Boolean).join(' · ')};
 });
 console.info('[Kalshi] Verificación #'+rover.roverEventId+' · '+rover.away.roverName+' @ '+rover.home.roverName);
 console.table([...sources,{Fuente:'Rover',...roverRow(row,plan,write)}]);
}
