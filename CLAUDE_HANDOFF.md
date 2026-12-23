# The Empty Throne · Contributor handoff

**Snapshot of 23 December 2026 · Working tree based on `ba6f72e`**

> Since this was written: the host can choose seasons of 1, 2 or 3 minutes (2 by default), `AGENTS.md` describes real-time play, and CCE is optional. Where this file disagrees with `AGENTS.md`, follow `AGENTS.md`.

Read this alongside [CLAUDE.md](CLAUDE.md) and [AGENTS.md](AGENTS.md). The game now runs in **simultaneous real time**. The latest phone redesign is **a standalone proposal awaiting review**. Continue design revisions in [docs/phone-redesign.html](docs/phone-redesign.html) until the owner asks for live integration.

## Check your copy first

At handoff, the changes were local and uncommitted. A fresh checkout of the base commit will still show turn-based play. Run `git status --short` and check the files below. A normal `git diff` omits untracked files.

- New runtime files are `engine/time.js`, `engine/legacy.js`, `public/clock.js`, `public/connection.js` and `server/lan.js`. The edited modules depend on them.
- New review files are this handoff, [docs/real-time-plan.md](docs/real-time-plan.md) and [docs/phone-redesign.html](docs/phone-redesign.html).
- Include the matching edits to the engine, server, phone and table clients, tests, balance runner, README and status notes. Edits to `.gitignore`, `CLAUDE.md` and `AGENTS.md` predated this work. Preserve them separately. Never share `saves/`, seat tokens or private campaign data.
- [GAME_DESIGN.md](GAME_DESIGN.md) records the original brief. Its rotation requirement and the turn-flow paragraphs in AGENTS.md are historical for new games. The real-time plan describes intent and proposed checks. Some checks remain open below. CCE was unavailable at handoff, so check that its index has these files before relying on search results.

## What the game is trying to preserve

Two to five friends share a public 3D medieval war table. Each lord governs, trades, fights and plots from a private phone. A dead king has left the capital open to conquest. Taking it earns the crown. Keeping it for a full year wins. House succession, vassalage, hidden marches, betrayal, evidence and diplomacy should still matter. Players need time to talk and read clues while the realm keeps moving.

Keep the server authoritative. State must survive a plain JSON round trip. Use seeded engine randomness, validate before mutating and escape player names. Keep secret fields behind `engine/view.js`. Never expose NPC loyalty or fear numerically. Retain the existing seeded map and public/private split.

## Live implementation

| Area | What changed and where to look |
| --- | --- |
| Clock | `engine/time.js` defines the 60,000 ms season, 20,000 ms decision window, `startClock` and `nextDueAt`. `engine/game.js` runs `advanceTo(S, target)` through all due work, even with no input. `S.now` is elapsed game time. `S.turn` counts calendar seasons. |
| Orders | New games use save version 2 and phase `live`. Every house starts ready. A successful decree or private word sets its own 60-second recharge. No banking or End Turn. Governing, diplomacy and other free actions retain their own validation and costs. |
| Government | Seasonal settlement weights taxes, rations and pay by time in force. Ownership and troop counts at close still matter. Private views include projected wages and grain use. Trade offers expire after three season lengths. Captivity changes invalidate stale ransoms. |
| Warfare | `engine/war.js` tracks muster and travel per army, one full season per edge. Same-time arrivals use friendly priority and seeded tie order. One engagement per province locks participants. Other provinces continue. Secret tactics resolve at the deadline even if both sides answer early. Siege steps wait on local relief fights. |
| Decisions and intrigue | `engine/core.js` and `engine/game.js` schedule and settle prompts by ID and owner. Battles and winter council allow 20 seconds. Other prompts generally allow one season. Defaults cover silence. `engine/plots.js` uses elapsed durations and an eight-season evidence window. Court events, harvests and ageing retain calendar timing. |
| Victory and bots | Check capital ownership after due effects at the same instant. A resolved capture can beat the four-season victory deadline. A pending fight alone cannot delay it. `think` schedules existing `engine/ai.js` decisions and delayed responses. `tools/balance.js` jumps to deadlines. |
| Screens | `public/clock.js` interpolates countdowns. `public/connection.js` handles heartbeat, reconnect and resync. The live `public/phone/` and `public/table/` clients show real-time status. The table lists simultaneous conflicts while the 3D scene focuses on one battle. |
| Persistence | `server/index.js` drives the clock, handles local host commands, rejects stale generations and deduplicates orders. It saves moves and timed events and checkpoints elapsed time. Loads start paused in v2. `engine/legacy.js` finishes a v1 rotation or pending resolution in a separate campaign copy, then converts at the boundary. Keep legacy-only turn controls until migration is proven. |

## Running and troubleshooting

Use Node 20+ in the repository root. Run `npm install` once, then `npm start`, or use `Play.cmd` on Windows. No build step. Run only one server on a given port. Use separate `PORT` and `SAVES` environment variables for an isolated test instance.

- **Host** — open [localhost:4600](http://localhost:4600). Host commands require a local connection. Use Menu to pause, resume or reopen a seat. If every human disconnects, reconnect a player before resuming. Long machine sleep also pauses play.
- **Phones** — use the QR code or the PC’s current Wi-Fi IPv4 address on port 4600 with path `/play`. Use the same trusted LAN and browser to reclaim a seat. `server/lan.js` prefers Wi-Fi over virtual adapters. `LAN_IP` can select another assigned address. Never hardcode the previous contributor’s IP.
- **Connection diagnosis** — try `/health` in the phone browser first. A timeout there points to routing, isolation or firewall issues. If it works, try `/play` and check for the page request and player connection in the server log. The prior QR pointed at a virtual adapter. Windows also blocked inbound traffic to the sandbox account. Running as the ordinary Windows user fixed that restriction. A physical phone subsequently reached the form and established a WebSocket. A complete multiplayer session remains untested.
- **Duplicate launch** — `EADDRINUSE` means another listener owns the port. Check the existing server before starting another. The WebSocket server now handles the forwarded listen error.
- **Battle freeze** — the supplied stack trace confirmed an uncaught Windows `EPERM` during `renameSync` of a temporary save. Node exited and the screens lost their connection. OneDrive locking was plausible but unconfirmed. Autosave now warns the host, retries after two seconds and guards against leaving with unsaved state. Keep the process open during retries. A simulation exception instead restores a checkpoint and pauses for diagnosis. Preserve both save files if recovering a crash.

## Phone design direction · study 02

Open [the single-file prototype](docs/phone-redesign.html) directly in a browser. It embeds its fonts, graphics and example data. The previous temporary preview on port 4601 was separate from the live server. No preview server is required on desktop. On mobile, use the three-dot menu for colours and reset. The desktop guide also jumps between views.

- Aim for a quiet, dark castle interior. Use flat blue-black panels, low-contrast SVG masonry, restrained brass accents, line icons and a plain heraldic banner. The supplied five-digit colour `#07162` was interpreted as **`#071620`**. Confirm the exact shade when reviewing.
- The latest revision removes the panoramic header, painted resource sprites, candlelit background and illustrated book/quill button. The Royal Decree button uses the same subdued parchment as the letter. Keep the expressive movement concentrated in writing and sealing.
- Try **Royal Decree → Raise soldiers → adjust levy → Seal & send**. The scrollable list contains all seven decrees. A choice moves into the letter with ink particles. Tap the inked title to replace it. A quill writes the order. A house-coloured wax seal lands with a shake and particles, then the letter slides upward. Reduced motion is supported.
- Tap resources for the seasonal ledger. Govern previews taxes, rations and pay. Public opinion uses one red frown, two yellow neutral faces or three green smiles. Lands and other stats use icons. Court, War, Lords and Letters are sample flows.
- The prototype has a paused sample clock, repeatable orders, fixed examples and simplified costs and forecasts. It has no server connection. Its simulated actions must never replace the engine rules.

## Suggested next work

1. Review the latest study on actual phones, especially narrow screens, tap targets, scrollable choices and animation speed. The HTML interaction checks used a temporary DOM harness. Visual rendering and motion were not verified in a browser.
2. If integration is approved, port the layout into `public/phone/` incrementally. Keep existing live commands, private views, validation, reconnect logic, cooldowns, prompt deadlines, defaults and all features absent from the prototype. Preserve drafts across state updates. Wait for server acknowledgement before showing a successful seal. Keep rejected drafts editable.
3. For accurate resource deltas, store a private per-house snapshot at the season boundary, define a fallback for older saves and compare all six current balances with that snapshot. The prototype uses sample prior values. Keep urgent battle and council prompts reachable while a letter is open.
4. Add deterministic tests for partially resolved legacy saves, pause/reload during decisions, identical command timelines with different tick sizes, stale replies and capital capture exactly at victory. Playtest a full session on multiple physical phones. Reconcile stale documentation as changes are accepted.

## Verification at handoff

`npm test` passed **10/10**. Coverage includes whole games, privacy, invalid input, independent recharges, unanswered prompts, two players, restart, LAN selection, duplicate startup and overlapping battles crossing a season with a disconnected player and simulated rename failure.

`npm run balance` finished **160/160** seeded bot games, 40 at each table size.

| Lords | Original mean seasons | Real-time mean seasons | Mean first crown in seasons |
| --- | ---: | ---: | ---: |
| 2 | 31.1 | 30.3 | 25.0 |
| 3 | 31.9 | 29.8 | 23.1 |
| 4 | 31.2 | 29.2 | 23.8 |
| 5 | 33.4 | 28.9 | 22.9 |

Bots finished faster and fought fewer battles. These figures do not establish human balance. Rerun both commands after gameplay changes. Follow [CONTRIBUTING.md](CONTRIBUTING.md) for review and approvals.
