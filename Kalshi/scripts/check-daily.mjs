import { readFile } from 'node:fs/promises';
import { compactCrosswalk } from './compact-map.mjs';
import { createTeamResolver } from '../src/team-resolver.js';
import { loadDailyEvents, easternDate } from '../src/daily-events.js';
const day=process.argv[2]??easternDate(new Date().toISOString());
const resolver=createTeamResolver(compactCrosswalk(JSON.parse(await readFile(new URL('../data/cbb-team-crosswalk.json',import.meta.url),'utf8'))));
const getJson=async url=>{
  const res=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(15000)});
  if(!res.ok)throw Error(new URL(url).hostname+' HTTP '+res.status);
  return res.json();
};
const result=await loadDailyEvents(resolver,day,{getJson,foxApiKey:process.env.FOX_API_KEY??'jE7yBJVRNAwdDesMgTzTXUUSx1It41Fq'});
console.log(JSON.stringify(result,null,2));
if(result.counts.kalshi!==result.counts.matched)process.exitCode=1;
