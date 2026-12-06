import {readFileSync} from 'node:fs';
const report=JSON.parse(readFileSync(process.argv[2],'utf8'));
console.log('AUDIT_COVERAGE '+JSON.stringify({day:report.day,...report.coverage}));
console.log('AUDIT_COUNTS '+JSON.stringify(report.counts));
const fields=['h1','h2','ot','ft'], providers=['espn','fox','kalshi'];
const coverage=Object.fromEntries(providers.map(p=>[p,Object.fromEntries(fields.map(k=>[k,report.events.filter(x=>Array.isArray(x.scores?.[p]?.[k])).length]))]));
console.log('AUDIT_PROVIDER_COVERAGE '+JSON.stringify(coverage));
const errors={};
for(const row of report.events)for(const [p,msg] of Object.entries(row.errors??{})){const key=p+': '+msg;errors[key]=(errors[key]??0)+1;}
console.log('AUDIT_ERRORS '+JSON.stringify(errors));
const states=Object.fromEntries(providers.map(p=>[p,report.events.reduce((acc,row)=>{const state=row.scores?.[p]?.state??'MISSING';acc[state]=(acc[state]??0)+1;return acc;},{})]));
console.log('AUDIT_STATES '+JSON.stringify(states));
for(const row of report.events){const {event,scores,comparison}=row;if(Object.values(comparison).includes('MISMATCH'))console.log('AUDIT_MISMATCH '+JSON.stringify({ticker:event.kalshi?.ticker,comparison,scores}));}
