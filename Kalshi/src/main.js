import { createTeamResolver } from './team-resolver.js';

// Injected by the build. This foundation intentionally performs no requests,
// DOM writes or result publication.
const resolver = createTeamResolver(__TEAM_MAP__);
console.info('[Kalshi ' + __VERSION__ + '] Team crosswalk ready: ' + resolver.size);
