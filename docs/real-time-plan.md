# The Empty Throne in real time

Review draft · 23 December 2026 · No gameplay changes

**Recommendation.** Let every lord act whenever ready. Give orders, journeys and decisions their own deadlines on one server clock. Keep seasons for harvests, winter, court life and the yearly council. Nobody presses End Turn. A battle in one province never stops business elsewhere.

This revises the rotation requested in [GAME_DESIGN.md](../GAME_DESIGN.md). Keep its strategic constraint that a lord must choose between big moves. Keep time to talk, delayed attacks, private intelligence, the public map and resumable games. All timings below are prototype values for review.

## What a minute of play looks like

Suppose spring starts at 0 seconds and summer at 60. At 45, Ash sends an army two provinces away. At 50, Briar spends a decree raising soldiers. Both can still bargain, change policy and speak to someone at court.

At 60, the books close. Ash's army has travelled only a quarter of its first leg. At 105 it crosses the first border, runs the usual sighting checks and Ash can issue another decree. At 110 Briar's soldiers finish gathering. At 165 the army arrives. Each commander privately picks a tactic by 185. The harvest or other business due at 180 still happens. A silent commander uses a standing order. The table sees the outcome, never the unplayed choices.

The important change is that a march ordered just before summer gains no free leg. Likewise, a new attack cannot prevent victory simply by opening a tactics screen.

## Decisions for review

| Choice | Proposed first version | What changes under another choice |
| --- | --- | --- |
| Pace and pause | 60 seconds per season. Local host can pause for discussion. No automatic global pause for prompts. | 90 seconds gives more room for diplomacy. Automatic battle pauses restore everyone's attention to a single fight, but unrelated fights can stop play repeatedly. |
| How much can I do? | One decree and one private word ready at the start. Each recharges independently over one season after use. No banking. | Two stored charges let a distracted lord catch up but allow back-to-back recruitment and attack. Per-action timers let rich houses build, raise and plot together, a much larger balance change. |
| How do I defend myself? | Secret tactics, 20 seconds, visible fallback on each phone. Resolve at the deadline even if both answered early. | Immediate resolution rewards fast replies and can disclose when an opponent responded. A longer window helps a player juggling several fights. |
| How does money work? | Keep seasonal payments and harvests. Weight tax, ration and pay settings by time in force. | Sampling only at close encourages last-second switches. Continuous resource flows change when loans, purchases, shortages and revolts matter and need separate balancing. |
| Who wins a close race? | Require uninterrupted control for four full season lengths from coronation. A capture resolved exactly at expiry beats victory. An unresolved challenge does not. | Counting calendar boundaries can shorten a reign. Requiring a peaceful capital lets repeated attacks delay victory indefinitely. |
| What if someone leaves? | Clock continues through one disconnect. Use defaults, allow reconnect, never hand the seat to AI automatically. Pause if all human players disconnect. | Bot takeover keeps production going but gives a bot control over private plans and diplomacy. |

**Pace estimate.** Current `npm run balance` finished 40/40 games at each size. Mean seasons to finish for 2, 3, 4 and 5 lords were 31.1, 31.9, 31.2 and 33.4. First crowns averaged 26.2, 24.3, 23.9 and 23.6. At unchanged season counts, 45 / 60 / 90 seconds imply roughly 23–25 / 31–33 / 47–50 minutes before pauses. These are conversions of turn-based bot results. Human timing, missed actions and response windows can change them substantially.

## Where turns enter the code

| Current dependency | Replacement |
| --- | --- |
| [engine/game.js](../engine/game.js) — `act` dispatches FREE before checking `active(S)`. `endTurn` advances through `S.order`, then creates `S.queue`. `startSeason` rotates priority. | Keep the three action tables and their validation. Replace active-seat checks and spent flags with per-house ready times. Remove `end`, `S.at`, rotation and the turn loop once callers move. Reject obsolete clients explicitly. |
| `advance` stops on any blocking prompt and handles the front battle. `force` defaults answers or skips a lord. [engine/core.js](../engine/core.js) supplies prompt IDs and defaults. | Replace the global queue with independently due work. Keep `settle` by prompt ID and owner. Associate every question with its battle, bill, reign or event. Retire Skip and the global blocking flag. |
| Current order is economy → march → battles → siege → plots → people → events → council → season. | Preserve this precedence for coincidences where possible. Stop scanning every army, plot and siege whenever any one becomes due. |
| [engine/view.js](../engine/view.js) exposes active/waiting state and the first battle. [public/phone/main.js](../public/phone/main.js) gates orders in `turnBar`, `rule` and court controls. [public/table/main.js](../public/table/main.js) names the active lord in `hud`. | Replace these contracts together. Table shows date, pause, public conflicts and crown countdown. Each phone shows its own readiness, deadlines, orders and reports. |
| [server/index.js](../server/index.js) receives moves, pushes views and handles save/load and host commands. [engine/ai.js](../engine/ai.js), tests and balance simulations depend on active turns. | Drive all of them from the same engine clock. Time must progress without WebSocket traffic. |

## Rules to carry forward

### Orders, money and diplomacy

- Apply existing immediate decree effects on acceptance, including building and feasting. Pay once. Only successful orders start recharge. Keep private words separate. Show which actions share a timer before confirmation. An unused charge stays ready.
- Keep free orders available, subject to existing costs and eligibility. Audit every FREE action for repeatable rewards and stale targets. Coalesce policy changes. Limit outstanding offers per pair and rate-limit spam separately from game balance.
- Keep one economic settlement per season, including upkeep, tribute, shortages, unrest and revolt checks. Accumulate time at each policy setting before changes and at close. Apply weighted contributions using existing setting effects, with one rounding step. Use closing ownership and troop counts initially. This means a just-raised army pays a full bill and a late conquest transfers the next payout. Show the projected bill. Test whether these incentives warrant prorating later.
- Keep trades immediate. Give offers three season lengths from creation, replacing the current turn-age filter. On acceptance recheck both inventories, captives, ownership and pact legality together. First valid acceptance spends the goods. Reject later conflicts without partial transfers. Bind prisoner and ransom requests to the current captivity. Use explicit expiry for timed treaties and laws, preserving permanent ones.

### Armies, battles and sieges

- Split [engine/war.js](../engine/war.js) `moveArmies` into muster completion and one path step per due army. Start with one season to muster and one per edge. Preserve pathfinding, morale cost on recall, return journeys, feints and private `sightings`. Recall cancels the old arrival and starts from the last reached province. Show this before confirmation.
- Charge winter losses once per leg ending in winter, using the closing season on a boundary. Preserve current sighting opportunities per edge. Check short routes separately against the design goal of warning after roughly 2–3 turns. A one-edge route cannot guarantee that delay. If guaranteed warning matters, add a preparation period or minimum approach time for hostile orders.
- Group same-time arrivals by province. Process friendly reinforcements first, then hostile groups in seeded, saved tie order. Allow one engagement per province. Queue further groups locally and reassess alliances, relief and ownership after each result. No global first battle. Independent provinces can fight simultaneously.
- Reuse `askBattle` and `resolveBattle` by battle ID. Commit participating armies, leaders and garrison until resolution. Reject conflicting orders such as recall or a second deployment. Apply normal economic costs, defer changes to committed strength until release, and revalidate deaths, captures and ownership before combat. Cancel invalid encounters and their prompts. Avoid duplicate casualties or a dead commander returning.
- Run siege supply and orders one full season after siege start, then at that interval. Keep starve/storm/bribe/lift and hold/sally/yield. Validate payment at execution. If a relief fight is pending, defer that province's siege step until the result, then run once if still valid. Preserve vassalage and continued play after a home falls.

### Intrigue, court, events and crown

- Replace [engine/plots.js](../engine/plots.js) `runPlots` decrements with a due time from each plot's existing duration. Recheck target, court, captivity and agent on completion. If invalid, expire privately without revealing why beyond the actor's knowledge. Keep evidence and false trails. Give investigations eight season lengths of evidence life. Keep the bot's shorter investigation preference separate.
- Retain a calendar index for seasonal hints, spy reports, illness, peace pressure, ambitions and annual ageing. Audit every use of `S.turn`, `since`, `left` and `until` by meaning. Never apply seasonal probabilities every clock tick. Keep loyalty and fear qualitative.
- Roll random events once per season. Give a full season to respond, settle defaults before the next roll and recheck affordability. Audit [content/events.js](../content/events.js) for safe defaults. Never assume the first listed option is affordable or harmless. Show the consequence of silence.
- Open council 20 seconds before winter ends. Close once at the boundary using the existing vote rule and default No. Apply the result to the new year. Keep votes private until close. Cancel obsolete kneel questions when the king changes, preserve the defy fallback and distinguish answering from later changes of allegiance.
- Record reign ID and coronation time on `crown`. Replace `S.turn > T.since` and `held++` with a deadline. Loss of the capital or removal of the monarch cancels that reign's victory. Recheck king and province 0 after all due effects. Freeze the game on victory, save once and reject further actions.

## Clock and delivery contract

1. **Engine.** Add `engine/time.js` with deterministic `advanceTo(S, targetMs)` and `nextDueAt(S)`. Store integer elapsed game time, season length, next boundary, pause state, ready times and deadlines on plain JSON records. Derive the next event by scanning these small collections initially. Avoid a second saved copy of each pending job. Keep seeded randomness in the engine.
2. **Ordering.** Server timestamps receipt using a monotonic clock and assigns an increasing sequence. Drain work due through that instant before validating the command. A reply must arrive strictly before its deadline. At ties close answers and freeze choices, settle closing economy, movement, battles, sieges, plots, court/events and council, then check victory and roll the calendar if due. Process bot decisions after world changes. Use stable IDs within each group except the explicit arrival tie draw. Record accepted commands with game time and sequence for replay tests.
3. **Server.** Wake at the next deadline and on incoming actions. Process overdue work chronologically, including several crossed boundaries, without dropping steps. On a long machine sleep, pause at the last safe point and tell the host instead of simulating unattended years. Cancel old wakeups on load, reset, pause and victory. Reject stale room generations and deduplicate retries by seat and command ID. Validate before mutation.
4. **Persistence.** Save accepted moves and meaningful timed outcomes, checkpoint elapsed time periodically and flush on pause or shutdown. Replace saves atomically. Save pending decisions, defaults, commitments, bot schedules, tie order and RNG state. Reload paused with remaining times intact. No offline progress. A crash can lose elapsed time since the last checkpoint. Host resumes after reconnect.
5. **Privacy and UI.** Send clock anchors and occasional corrections. Animate countdowns locally and resync on reconnect or tab focus. Never broadcast the next secret job, actor or hidden route. Avoid public updates triggered solely by private activity. Keep timers out of full-page `draw` and map `sync`. Preserve form drafts, focus and open sheets across other players' actions. Sort private questions by deadline and show defaults. Keep [map generation](map.md) unchanged.
6. **Bots.** Replace `runBots` and `botTurn` with scheduled decisions on readiness, offers, prompts and relevant state changes. Add seeded reaction delays and bounded retries. Use normal command validation and the same deadlines. Avoid instant counters based on hidden information. Fast-forward simulations directly to due times.

## Migration and review gates

1. **Characterize current rules.** Save synthetic fixtures for partial rotations, unresolved battles, winter votes, active sieges, plots and a king one season from victory. Inventory all turn-based fields in rules, content, messages and views. Capture baseline results in [tools/balance.js](../tools/balance.js). Keep real save data private.
2. **Build a playable slice.** Behind a development switch, run two phones with simultaneous decrees, private words, free trade, a seasonal ledger, pause and save/resume. Show readiness and date on both surfaces. Verify a silent phone cannot stall time. Review pace before converting all systems.
3. **Convert war and victory together.** Implement travel, sightings, independent fights, siege orders and exact reign deadlines. Play through a contested capital with a disconnected defender. Check simultaneous relief and conquest before enabling bots.
4. **Convert remaining systems.** Move plots, people, events, diplomacy expiries, annual votes and bots to their chosen clocks. Replace active-seat assumptions in [test/engine.test.js](../test/engine.test.js), [test/server.test.js](../test/server.test.js) and the balance runner.
5. **Protect old campaigns.** Version saves. Keep a small isolated legacy reader and resolution path until migration is proven. For old saves mid-rotation, finish the current season under old rules. For a partial resolution, resume exactly at the saved queue and prompts. At the next clean season start, before bots act, create a separate paused save. Convert remaining plot steps, path progress, offer ages and credited reign seasons. Preserve RNG, IDs, reports and unresolved nonblocking choices. Keep completed games viewable. Leave originals untouched and reject unknown formats clearly.
6. **Cut over.** Remove live turn paths, obsolete buttons, skip commands, waiting banners and duplicated turn wording. Keep legacy code isolated for conversion. Update README, status, assistant guide and design history after approval. Avoid leaving two live rulesets or large commented blocks.

## Acceptance checks

- With a fake clock, compare one large advance, many irregular advances and save/reload halfway. Same seed and command timeline must produce the same outcomes, RNG and private reports. No real sleeps in balance tests.
- Race duplicate decrees, conflicting trades, recall at arrival, stale ransom, answers just before/at/after expiry, simultaneous capital arrivals and capture exactly at victory. Rejected orders spend nothing. Resolve each outcome once.
- Run two independent battles during council with a third lord issuing orders. Disconnect, reconnect, pause, replace the room and resume. Check pending questions, stale callbacks, frozen timers and no progress during downtime.
- Inspect public and opposing views during secret marches, plots and unanswered tactics. Check payloads and update timing. Test several real phones on Wi-Fi, including a backgrounded browser, typing through updates and reading concurrent prompts.
- Repeat 160 seeded games across 2–5 seats. Compare finish rate, elapsed seasons, first crown, battles, siege frequency, regional wins and plots. Track missed prompts, unused readiness and action counts by seat. Current bots average only 0.3–0.5 plots per game, so add dedicated intrigue scenarios. Playtest whether friends still have time to bargain and read clues before tuning speed.
