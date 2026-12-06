// Validate the canonical source before producing the runtime payload.
export function compactCrosswalk(master) {
  if (master?.schema_version !== 1 || master.league !== "NCAAMB" || !master.teams || typeof master.teams !== "object" || Array.isArray(master.teams)) throw new Error("Invalid master crosswalk");
  const result = Object.create(null);
  const unique = [new Set(),new Set(),new Set(),new Set()];
  const entries = Object.entries(master.teams);
  if (!entries.length || master.counts?.matched !== entries.length || master.counts?.rover_teams !== entries.length || master.counts?.ambiguous !== 0 || master.counts?.unmatched !== 0) throw new Error("Incomplete master crosswalk");
  for (const [key,team] of entries) {
    if (!/^\d+$/.test(key) || key !== team.rover_code || typeof team.espn_id !== "string" || !/^\d+$/.test(team.espn_id) || typeof team.fox_id !== "string" || !/^\d+$/.test(team.fox_id) || typeof team.kalshi_id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(team.kalshi_id) || typeof team.kalshi_abbreviation !== "string" || !/^[A-Z0-9]+$/.test(team.kalshi_abbreviation)) throw new Error("Invalid team: "+key);
    const row=[team.espn_id,team.fox_id,team.kalshi_id.toLowerCase(),team.kalshi_abbreviation];
    row.forEach((id,i)=>{if(unique[i].has(id))throw new Error("Duplicate provider ID: "+id);unique[i].add(id);});
    result[key]=row;
  }
  return result;
}
