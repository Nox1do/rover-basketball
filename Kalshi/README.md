# Kalshi — CBB (0.0.12)

Independent project; CBB EF Score is unchanged. Independent userscript with verified GitHub distribution.

- `data/cbb-team-crosswalk.json`: canonical Rover / ESPN / FOX / Kalshi identities and provenance.
- `scripts/compact-map.mjs`: strict validation and compact arrays.
- `src/team-resolver.js`: in-memory indexes, exact identity and pair matching.
- `scripts/build.mjs`: esbuild browser IIFE with embedded compact data, Firefox target.
- `dist/`: latest verified GitHub distribution; `versions/`: immutable published archives.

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

## Daily event matching

Run `npm run check:daily -- 2026-12-05` to retrieve ESPN and FOX daily JSON and paginate Kalshi milestones. Exact team identities, Eastern date, unique pair and maximum 45-minute start-time difference are required. The FOX public client key is inherited from CBB EF Score; override with `FOX_API_KEY`. Time differences remain visible. This read-only CLI/module is not yet wired into the Rover UI or browser build.

Kalshi docs: https://docs.kalshi.com/api-reference/milestone/get-milestones

## Score normalization (read-only, experimental)

Run `npm run check:scores -- 2026-12-05 > audit-2026-12-05.json` from Kalshi with network access. ESPN scoreboard supplies period lines, FOX event JSON supplies labeled line scores, Kalshi batch supplies cumulative scores and state, and Kalshi game_stats supplies play-by-play by milestone. Results are `[away, home]` in ESPN/Rover orientation; H1 and H2 exclude OT; OT is summed separately; FT includes OT. Missing or incomplete evidence stays null. MATCH/MISMATCH/MISSING describe field-level agreement only, not authority to publish. Per-game errors are isolated. The test suite includes a reduced real Villanova fixture and synthetic OT and 113-game batch fixtures. Live coverage of all H1/H2/OT/FT across all providers is not yet verified; some Kalshi games have empty PBP. The audit is not wired into the userscript or production UI.

### Finalized Kalshi PBP recovery

The normalizer now accepts corroborated cross-period cumulative scores for finalized games only. It records per-field evidence (`PBP_END`, `PBP_CONTINUITY`, `PBP_DIFFERENCE`, `FINAL_MINUS_H1_AND_OT`, `FINAL_MINUS_REGULATION`, `NO_OVERTIME`, `LIVE_DATA_FINAL`). Incomplete evidence remains null. `verification` labels distinguish triple agreement, ESPN/FOX agreement, disagreement and insufficient evidence; they are not publication authorization. Settlement reconstruction remains an optional research script because coverage is limited and settlement sources may overlap with ESPN. No automatic market queries are added to the score adapter.

## Rover preview

The browser bundle reuses CBB EF Score 0.0.18 compact bar styles and classic/RV2 identity adapter. It reads only the selected event, uses a short daily cache, exposes the three scores in the tooltip and console, and isolates manual/disabled overrides. The refresh button fills verified score fields only after explicit user action; it never submits the form. A manual ID must match the verified date and teams. Use only the preview artifact until the write workflow has been explicitly tested and approved.

## Guarded field filling

Only an explicit click on refresh fills the selected Rover form. Automatic linking and manual binding never write scores. A final needs complete consistent ESPN and FOX splits plus confirmed Kalshi FT; missing individual Kalshi partials allow ESPN/FOX agreement. Every available disagreement blocks. H1 needs ESPN/FOX confirmed H1 and live Kalshi state, with any available Kalshi H1 agreeing. The writer verifies all original controls, blocks H1 downgrade from final, stages values and dispatches input/change events. Q2=H1, Q4=H2, Q1/Q3=0, OT aggregate, TOT=FT; status 2/3 and Edited=1 on changes. No submit, save or ticket processing. Do not run competing writers together. Browser tests use simulated Rover editors; real environment validation is still required.

## Saved partials (0.0.10)

Once the event and verified scores are loaded, Kalshi automatically checks Q2 (H1) for H1 completed and Q2/Q4 (H1/H2) for Finalized. This comparison uses the scores already obtained for the preview and leaves the form values intact. Refresh can repeat the check with fresh scores. The check uses the saved values shown in Rover with `Edited=0` and the scores accepted by the existing source checks. Differences block the write and tint only the affected inputs in translucent red. Each tint shows the saved and verified values on hover. The console entry `[Kalshi] Diferencia guardada` includes the event ID, timestamp, trigger and changed fields. The audit can verify H1 while H2 is pending. Amber identifies the disputed inputs. Hover to see the source values and the last confirmation recorded for the event in the current page session. A matching saved comparison clears the tint. Rechecking with unsaved changes, unlinking an event, or losing the audit also clears stale tints. Differences in an editor with unsaved changes are held for review without marking them as saved discrepancies.

## Performance (0.0.2)

Search preloads event identities (5 min cache), indexed by Rover team pair.

## Result preparation (0.0.5)

Selecting a row starts four fresh GETs in parallel (ESPN summary, FOX event, Kalshi live data and play-by-play). Refresh shares the selected row's pending verification. A complete result that already passed field validation can be reused once within five seconds from the start of that verification for a result that is still pending. Refresh in a completed state requests a fresh score check. The bar mounts when the editor appears and updates in place. The bar can show a disabled loading state while the editor identity is being confirmed. The console log `[Kalshi] Apertura` measures the editor, bar, identity and final status from the same click. Scheduled games display their ESPN start time in Eastern time. The console log `[Kalshi] Latencia` shows whether refresh used preparation and reports the time from click to field update.

## Installation and automatic updates

Install once from https://raw.githubusercontent.com/Nox1do/rover-basketball/main/Kalshi/dist/Kalshi.user.js in Firefox/Tampermonkey. Keep script updates and automatic installation enabled in Tampermonkey. The stable metadata URL is `dist/Kalshi.meta.js`; the full script is `dist/Kalshi.user.js`. Name and namespace remain stable. For a release, update `VERSION`, `package.json` and `CHANGELOG.md` together, then push main. GitHub Actions runs unit tests, builds, checks syntax and executes Firefox tests. A separate write-permission job publishes only the tested artifact on main; it rejects downgrades and modified already-published versions, preserves `versions/Kalshi-vX.Y.Z.user.js`, and pushes without force. Pull requests cannot publish. To verify a checkout: `npm run check:release`. No change to score logic in 0.0.3.

## Loading indicator (0.0.4)

The compact result badge displays a CSS spinner rather than temporary linking, querying or updating text. Accessible labels retain the current operation and reduced-motion preferences are respected. Final scores and errors remain visible after the request resolves. No additional requests or artificial delay.
