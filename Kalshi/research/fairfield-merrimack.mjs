import { readFileSync } from 'node:fs';
import { compactCrosswalk } from '../scripts/compact-map.mjs';
import { createTeamResolver } from '../src/team-resolver.js';
import { createBrowserService } from '../src/browser-service.js';

const matrix = JSON.parse(readFileSync(new URL('../data/cbb-team-crosswalk.json', import.meta.url), 'utf8'));
const resolver = createTeamResolver(compactCrosswalk(matrix));
const out = (tag, value) => console.log(tag, JSON.stringify(value));
async function get(url) {
  const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw Error('HTTP ' + response.status);
  const data = await response.json();
  const path = new URL(url).pathname;
  const ts = response.headers.get('date');
  if (path.endsWith('/data') && data.header) {
    const { id, eventStatus, statusLine, leftTeam, rightTeam } = data.header;
    const teams = [leftTeam, rightTeam].map(x => [x?.name, x?.score]);
    const lines = data.linescore?.rows?.map(r => r.columns?.map(c => [c.index, c.text]));
    out('FOX_1245673', { ts, id, eventStatus, statusLine, teams, lines });
  }
  if (path.endsWith('/batch')) {
    const m = data.live_datas?.[0];
    const d = m?.details;
    out('KALSHI_1245673', { ts, id: m?.milestone_id, status: d?.status, period: d?.period, clock: d?.period_remaining_time, score: [d?.away_points, d?.home_points], provider: d?.provider, resultPending: d?.result_pending, updated: d?.last_updated_ts });
  }
  return data;
}
const service = createBrowserService(resolver, get);
const day = await service.daily('2026-12-06', { fresh: true });
const e = day.result.events.find(row => row.espn?.id === '401909732');
out('MATCH_1245673', e ?? null);
if (e?.status === 'MATCHED') {
  const r = await service.scores(e, { fresh: true });
  out('SCORES_1245673', { rawStatus: r.sourceStatus, scores: r.scores, errors: r.errors, comparison: r.comparison, verification: r.verification });
}
const listing = await get('https://api.elections.kalshi.com/trade-api/v2/events/KXNCAAMBGAME-26DEC06WAKEMASS?with_nested_markets=true');
out('MARKETS_1245673', listing.event?.markets?.map(m => ({ticker:m.ticker, status:m.status, result:m.result})) ?? []);
