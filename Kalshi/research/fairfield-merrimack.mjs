const root = 'https://api.elections.kalshi.com/trade-api/v2';
const fixtures = [
  ['WAKEMASS', 'ce9a9c47-224a-5105-8657-38178c00b41e'],
  ['FAIRMRMK', 'bd994f55-2bea-594d-83ef-4f6ab1a92e09']
];
async function get(path) {
  const res = await fetch(root + path, {signal: AbortSignal.timeout(12000)});
  return {status: res.status, data: await res.json(), date: res.headers.get('date')};
}
const out = (tag, data) => console.log(tag, JSON.stringify(data));
const available = await get('/series?category=Sports');
const catalog = (available.data.series ?? []).filter(x => x.ticker.startsWith('KXNCAAMB'));
out('SERIES_COVERAGE', {status: available.status, size: available.data.series?.length, series: catalog.map(x => [x.ticker,x.title])});
const productNames = [...new Set([
  'GAME','SPREAD','TOTAL','1H','1HSPREAD','1HTOTAL','2H','2HSPREAD','2HTOTAL',
  ...catalog.filter(x => /half|1h|2h/i.test(x.ticker+' '+x.title)).map(x => x.ticker.slice('KXNCAAMB'.length))
])];
await Promise.all(fixtures.map(async ([suffix,id]) => {
  const base = '/live_data/milestone/'+id;
  const specs = productNames.map(tag => ['KXNCAAMB'+tag, '/events/KXNCAAMB'+tag+'-26DEC06'+suffix+'?with_nested_markets=true']);
  await Promise.all([
    ...specs.map(async ([series,path]) => {
      const r = await get(path);
      const ms = r.data.markets ?? r.data.event?.markets ?? [];
      out('MARKET_COVERAGE', {fixture:suffix,series,status:r.status,count:ms.length,markets:ms.filter(x=>x.result||ms.length<=3).map(m=>[m.ticker,m.status,m.result]).slice(0,25)});
    }),
    (async () => {
      const [live,pbp] = await Promise.all([get(base),get(base+'/game_stats')]);
      const s = live.data.live_data?.details;
      const periods = (pbp.data.pbp?.periods ?? []).map(p => {
        const last = [...(p.events??[])].sort((a,b)=>a.sequence-b.sequence).at(-1);
        return {period:p.period_number,count:p.events?.length,last:last&&[last.clock,last.away_points,last.home_points]};
      });
      out('SPORTS_COVERAGE', {fixture:suffix,date:live.date,status:s?.status,provider:s?.provider,resultPending:s?.result_pending,away:s?.away_points,home:s?.home_points,pbpStatus:pbp.status,periods});
    })()
  ]);
}));
