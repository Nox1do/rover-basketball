# Kalshi — CBB foundation (0.0.1)

Independent project; CBB EF Score is unchanged. This is an identity/build foundation, **not a production score userscript**.

- `data/cbb-team-crosswalk.json`: canonical Rover / ESPN / FOX / Kalshi identities and provenance.
- `scripts/compact-map.mjs`: strict validation and compact arrays.
- `src/team-resolver.js`: in-memory indexes, exact identity and pair matching.
- `scripts/build.mjs`: esbuild browser IIFE with embedded compact data, Firefox target.
- `dist/`: generated locally or as a CI artifact; not a public installation release.

```sh
npm install
npm test
npm run build
npx playwright install firefox
npm run test:firefox
```

The compact tuple is [espn_id, fox_id, kalshi_uuid, kalshi_abbreviation], keyed by Rover code. Abbreviations are auxiliary; use UUIDs for Kalshi results. The resolver returns null for unknown or nonmatching teams. Pair matching alone does not identify an event date or start time: future provider modules must also verify league, date and event identity.

To update teams, edit the canonical JSON, validate it and rebuild. No runtime request for the map. Do not publish/update the userscript until score adapters, event checks, UI and H1/H2/OT/FT validation are implemented and tested.

Documentation: https://esbuild.github.io/api/ ; https://www.tampermonkey.net/documentation.php
