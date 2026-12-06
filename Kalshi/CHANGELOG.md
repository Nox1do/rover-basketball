## 0.0.19

- Discover advertised period markets from milestone metadata; query omitted advertised events directly.
- Retain H1 observations separately from fresh score consensus, with provider, timestamp and correction diagnostics.
- Add regression coverage for Little Rock / Arkansas State and missing play-by-play.

# Changelog

## 0.0.16

- Print a verification table in the browser console with provider states, scores and the reason Rover is waiting or blocked.

## 0.0.15

- Recognize FOX's `HALF` status as halftime and use its first-half line score for verification.

## 0.0.14

- Increase the live scoreboard and clock text size in Rover.
- Retain the H1 supported by Kalshi plays during pending final confirmation. Display H1 when all scores for that half agree and keep the final on hold until confirmed.

## 0.0.13

- Show the live period, accumulated score and source clock together in a single warm-colored badge. Keep H1 visible after halftime and label overtime as OT, OT2 and onward.

- Corroborate H1 using Kalshi's halftime snapshot or consecutive plays across the start of H2. Keep ESPN and FOX agreement mandatory when filling H1 and block conflicting scores.

## 0.0.12

- Clear stale score warnings after an unsaved edit is rechecked, when unlinking a game, and when the current result cannot be audited. Preserve prior confirmations for later checks.

## 0.0.11

- Keep the toolbar neutral during score warnings. Color the status badge and any affected score cells.

## 0.0.10

- Audit saved halves independently. Mark confirmed differences in red and disputed cells in amber with their source values and any previous confirmation.

## 0.0.9

- Check saved halves automatically when a loaded Rover event has verified scores. Refresh can recheck and still blocks writes on differences.

## 0.0.8

- Compare saved partials with verified scores on explicit refresh. Check Q2 at H1 complete and Q2/Q4 at Finalized, for both teams.
- Highlight differing inputs in translucent red, show saved and verified scores on hover, and block the write. Log the difference and its timestamp.

## 0.0.7

- Show a disabled bar when the selected game's fields are visible while Rover confirms its identity. Check for direct property changes during the opening frames.
- Log the script version and separate the editor, bar, identity check and result timings.

## 0.0.6

- Mount the results bar as soon as Rover inserts the editor. In RV2, show the loading indicator with controls disabled while the event identity is being confirmed.

## 0.0.5

- Start fresh ESPN, FOX and Kalshi verification as the selected row opens. Refresh shares the pending request or uses a verified result once within five seconds of the request start.
- Keep the compact bar mounted while status and scores change. Show the scheduled start in Eastern time for pregame events.

## 0.0.4

- Replace transient linking, preview and update text with a compact animated CSS spinner. Keep the verified result and error messages, existing controls, accessibility labels and reduced-motion support. No networking or score-writing changes.

## 0.0.3

- Add stable Tampermonkey update/download URLs, immutable version archives and automatic GitHub publication gated by unit and Firefox tests. No change to score verification or writing logic.

## 0.0.2

- Preload daily event identity, index by team pair, render links immediately, cache previews and parallelize direct event requests. Fresh writes bypass cached scores and do not share pending preview requests. Add latency telemetry and regression tests.

## 0.0.1 (foundation)

- Master team crosswalk and validated compact build.
- Identity resolution using Rover, ESPN, FOX and Kalshi UUIDs.
- Safe pair matching independent of provider ordering.
- Modular esbuild foundation; no score fetching or publishing yet.

- Add exact daily event matching, 113-game real fixture, and 365-team catalog.

- Add experimental ESPN/FOX/Kalshi period normalizers and read-only score audit with Kalshi batch pagination and bounded requests.

- Integrate corroborated finalized-game PBP continuity and score provenance; classify dual vs triple agreement without publishing results.

- Add original compact CBB EF Score visual shell with isolated DOM/storage, classic/RV2 adapter, and read-only selected-event verification.

- Add explicit guarded H1/final result field filling; preserve original mapping and never submit. Verify triple FT and dual/triple partial agreement.
