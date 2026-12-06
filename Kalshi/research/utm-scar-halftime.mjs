import { readFileSync } from 'node:fs';
import { adaptEspnSummary } from '../src/browser-service.js';
import { normalizeEspn, normalizeKalshi } from '../src/score-normalizer.mjs';

const kalshi = 'https://api.elections.kalshi.com/trade-api/v2';
const game = 'KXNCAAMBGAME-26DEC06UTMSCAR';
const halfMarket = 'KXNCAAMB1H-26DEC06UTMSCAR-SCAR';
const espnId = '401921822';
const { teams } = JSON.parse(readFileSync(new URL('../data/cbb-team-crosswalk.json', import.meta.url)));
const [away, home] = [teams['874'], teams['996']];
const log = (tag, value) => console.log(tag, JSON.stringify(value));

async function get(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(15_000), headers: { Accept: 'application/json' } });
    log('GET', { url, status: response.status, date: response.headers.get('date'), age: response.headers.get('age') });
    if (response.ok) return await response.json();
    log('RESPONSE', (await response.text()).slice(0, 500));
  } catch (error) {
    log('ERROR', { url, message: error.message, cause: error.cause?.code });
  }
  return null;
}

const espnUrl = new URL('https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/summary');
espnUrl.searchParams.set('event', espnId);
const query = new URLSearchParams({ related_event_ticker: game, limit: '100' });
const [related, eventResponse, marketResponse, espn] = await Promise.all([
  get(kalshi + '/milestones?' + query),
  get(kalshi + '/events/' + game),
  get(kalshi + '/markets/' + halfMarket),
  get(espnUrl)
]);
const markets = marketResponse?.market;
if (markets) log('HALF_MARKET', { status: markets.status, result: markets.result, settlement: markets.settlement_ts });
const espnTime = espn?.header?.competitions?.[0]?.date ?? '2026-12-06T17:00:00Z';
const espnMatch = { status: 'MATCHED', espn: { id: espnId, away: away.espn_id, home: home.espn_id, time: espnTime } };
if (espn) {
  const summary = adaptEspnSummary(espn, espnMatch);
  log('ESPN', { status: summary.competitions[0].status, score: normalizeEspn(summary, espnMatch) });
  const h1 = (espn.plays ?? []).filter(play => play.period?.number === 1);
  const h2 = (espn.plays ?? []).filter(play => play.period?.number === 2);
  const keys = ['id','sequenceNumber','type','text','clock','awayScore','homeScore','wallclock'];
  const select = play => Object.fromEntries(keys.filter(key => key in play).map(key => [key, play[key]]));
  log('ESPN_BOUNDARY', { lastH1: h1.slice(-3).map(select), firstH2: h2.slice(0, 3).map(select) });
}

const known = new Map();
function add(rows) {
  for (const row of rows ?? []) {
    if (row?.id && row.type === 'basketball_game') known.set(row.id, row);
  }
}
add(related?.milestones);
add(eventResponse?.milestones);
if (![...known.values()].some(m => m.details?.main_game_event_ticker === game)) {
  const daily = new URLSearchParams({
    category: 'Sports', type: 'basketball_game', competition: 'NCAAMB',
    minimum_start_date: '2026-12-06T14:00:00Z', limit: '200'
  });
  const day = await get(kalshi + '/milestones?' + daily);
  add(day?.milestones?.filter(row => row.details?.main_game_event_ticker === game));
}
log('MILESTONES', [...known.values()]);
if (known.size === 0) throw Error('No basketball milestone for ' + game);

await Promise.all([...known.values()].map(async milestone => {
  const id = encodeURIComponent(milestone.id);
  const [batch, stats] = await Promise.all([
    get(kalshi + '/live_data/batch?milestone_ids=' + id),
    get(kalshi + '/live_data/milestone/' + id + '/game_stats')
  ]);
  const live = batch?.live_datas?.find(item => item.milestone_id === milestone.id);
  log('LIVE', { id: milestone.id, live });
  log('STATS_KEYS', { id: milestone.id, root: Object.keys(stats ?? {}), pbp: Object.keys(stats?.pbp ?? {}) });
  for (const period of stats?.pbp?.periods ?? []) {
    const events = [...(period.events ?? [])].sort((a, b) => a.sequence - b.sequence);
    const keys = ['event_type','clock','sequence','away_points','home_points','attribution','wall_clock','updated_time','created_at','description'];
    const select = item => Object.fromEntries(keys.filter(key => key in item).map(key => [key, item[key]]));
    log('PERIOD_BOUNDARY', {
      id: milestone.id, number: period.period_number, type: period.period_type, count: events.length,
      first: events.slice(0, 6).map(select), last: events.slice(-6).map(select)
    });
  }
  const order = [milestone.details?.away_team_id, milestone.details?.home_team_id];
  const awayIndex = order.indexOf(away.kalshi_id), homeIndex = order.indexOf(home.kalshi_id);
  if (!live || awayIndex < 0 || homeIndex < 0) return;
  const match = { status: 'MATCHED', kalshi: { id: milestone.id, away: away.kalshi_id, home: home.kalshi_id }, kalshiOrder: { awayIndex, homeIndex } };
  log('NORMALIZED', { id: milestone.id, score: normalizeKalshi(live, stats, match) });
}));
