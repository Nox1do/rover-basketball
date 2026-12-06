// Runtime-only resolver. Never matches using approximate names.
export function createTeamResolver(compact) {
  const providers = ["rover","espn","fox","kalshi","kalshiCode"];
  const indexes = new Map(providers.map(name=>[name,new Map()]));
  function keyFor(provider,id) {
    if (typeof id !== "string" && (typeof id !== "number" || !Number.isSafeInteger(id) || id < 0)) return null;
    const value=String(id).trim();
    if (!value) return null;
    if (provider==="kalshi") return value.toLowerCase();
    if (provider==="kalshiCode") return value.toUpperCase();
    return value;
  }
  for (const [rover,row] of Object.entries(compact)) {
    if (!Array.isArray(row) || row.length!==4) throw new Error("Invalid compact team: "+rover);
    const [espn,fox,kalshi,kalshiCode]=row;
    const team=Object.freeze({rover,espn,fox,kalshi,kalshiCode});
    for (const provider of providers) {
      const key=keyFor(provider,team[provider]);
      const index=indexes.get(provider);
      if (!key || index.has(key)) throw new Error("Invalid or duplicate "+provider+" ID: "+key);
      index.set(key,team);
    }
  }
  function find(provider,id) {
    const index=indexes.get(provider);
    if (!index) throw new Error("Unknown team provider: "+provider);
    return index.get(keyFor(provider,id))??null;
  }
  function matchPair(reference,candidate) {
    const home=find(reference.provider,reference.home);
    const away=find(reference.provider,reference.away);
    const first=find(candidate.provider,candidate.first);
    const second=find(candidate.provider,candidate.second);
    if (!home||!away||!first||!second||home===away||first===second) return null;
    if (first===away&&second===home) return Object.freeze({awayIndex:0,homeIndex:1});
    if (first===home&&second===away) return Object.freeze({awayIndex:1,homeIndex:0});
    return null;
  }
  return Object.freeze({size:indexes.get("rover").size,find,matchPair});
}
