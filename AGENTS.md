# The Empty Throne: guide for AI assistants

Read this file first. It is meant to replace reading the whole codebase: find your task in "Where to change things", open only those files, and search for the symbol names given here.

- Working on the 3D map? Also read `docs/map.md`.
- Want to know what is missing or untested? Read `docs/status.md`.
- Why the game is the way it is: `GAME_DESIGN.md`. Items marked "(proposed)" were never confirmed by Gabriel, the owner.

## What this is

A medieval strategy game for 2 to 5 friends in one room. One computer runs the server and shows a 3D map on a big screen. Each player's phone is a private screen that shows their secrets and sends their orders. The king is dead: take the capital, be crowned, survive four seasons.

Plain JavaScript ES modules, Node 20+, no build step, no framework, no TypeScript. Dependencies: `three`, `ws`, `qrcode` and three font packages. Ask Gabriel before adding another.

## Commands

| Command | What it does |
|---|---|
| `npm install` then `npm start` | Runs the game. Big screen at http://localhost:4600, phone at http://localhost:4600/play |
| `npm test` | Rules, secrecy, saves, server. Takes seconds. Must pass before a pull request |
| `npm run balance` | Plays 160 games between computer lords. Run it after changing any number |

Set the `PORT` and `SAVES` environment variables to run a second copy without touching the real saves. Restart the server after editing `engine/`, `content/`, `shared/` or `server/`. Browser files only need a page reload.

## How it fits together

```
phone  --{t:'act', a:{type:...}}-->  server/index.js  -->  act(S, pid, a) in engine/game.js
phone  <--{t:'state', pub, me}-----  privateView(S, pid) \
table  <--{t:'state', pub}---------  publicView(S)        } engine/view.js
```

- `S` is the entire game state: plain JSON, saved as is to `saves/`. No classes, functions, Dates, Maps or Sets inside it.
- The server owns the truth. Browsers only draw what they receive and send requests.
- One turn is one season. Each lord acts in `S.order`, then `endTurn` fills `S.queue` and `advance` runs the `STEPS` in `engine/game.js`: economy, march, battles, siege, plots, people, events, council (winter only), season.
- `advance` stops whenever a blocking prompt waits for an answer, and continues when it is answered.
- Actions live in three tables in `engine/game.js`: `FREE` (any time), `WORD` (one per turn, about one person) and `DECREE` (one per turn, the big moves).

## Files

| File | Job | Look for |
|---|---|---|
| `content/events.js` | Random events and council laws | `EVENTS`, `LAWS`. The format is explained at the top |
| `content/rules.js` | Prices, buildings, plots, tactics, ambitions | `TAX`, `BUILDINGS`, `PLOTS`, `TACTICS`, `AMBITIONS` |
| `content/people.js` | Names, roles, traits, wants, hint texts | `ROLES`, `TRAITS`, `WANTS`, `HINTS` |
| `engine/core.js` | Helpers used by all rules | `rand`, `chance`, `pick`, `tell`, `log`, `ask`, `feel`, `record`, `makeNpc` |
| `engine/game.js` | Setup, actions, turn flow, economy | `createGame`, `act`, `advance`, `settle`, `STEPS`, `applyEffects` |
| `engine/war.js` | Marching, battles, sieges, capture, crowning | `moveArmies`, `resolveBattle`, `runSieges`, `takeProvince`, `crown` |
| `engine/plots.js` | Spies, poison, clues, investigations | `runPlots`, `spyReports`, `hint`, `investigate` |
| `engine/ai.js` | Computer lords | `botTurn`, `botAnswer`, `botOffer` |
| `engine/view.js` | Decides who may know what | `publicView`, `privateView` |
| `server/index.js` | Web server, seats, saving | `HANDLERS`, `HOST`, `MOUNTS` |
| `shared/world.js` | Map layout from a seed, used by server and browser | `makeWorld`, `findPath`, `REGIONS` |
| `shared/emblems.js` | Shield emblems | `EMBLEMS`, `shieldSVG` |
| `public/phone/main.js` | The whole phone interface | `PAGES` (tabs), `SHEETS` (pop-ups), `CLICK` (buttons) |
| `public/phone/portrait.js` | Draws faces as SVG | `portrait` |
| `public/table/main.js` | Big screen: lobby, panels, news cards | `render`, `hud`, `news` |
| `public/table/*.js` (others) | The 3D map | see `docs/map.md` |

## Rules that must not be broken

1. **Secrets.** Anything secret passes through `engine/view.js`, and `publicView` must never contain it. Everyone is on the same Wi-Fi and can open the browser tools. Never send whole NPC or army objects.
2. **Loyalty and fear are never shown as numbers**, only through the hint texts.
3. **Randomness** inside `engine/` comes only from `rand(S)` and its helpers, never `Math.random()`, so that saves and tests replay exactly.
4. **Never trust the phone.** Validate every field with `int`, `own`, `mine`, `other` and `need`. Check everything before changing `S`: a thrown error does not undo changes already made. Errors for players are plain `Error` with a readable sentence.
5. **Escape names.** Players type their own names. Wrap them in `esc()` in any HTML.
6. **Saves.** Give new fields in `S` a safe fallback when missing, or old saves break.
7. **Tone.** Realistic, no magic. Dark is welcome, but cruelty has a price. Betrayal always has a cause and a warning sign, never pure luck.
8. **Wording.** Short, plain, dry sentences. No numbers where a hint will do.

## Where to change things

**New random event.** Add an entry to `EVENTS` in `content/events.js`. Nothing else is needed. A new kind of effect goes in `applyEffects`, and a new condition goes in the `events` step, both in `engine/game.js`.

**New law.** Add it to `LAWS`, then make it do something: search `S.law?.id` in `engine/` for examples. A law with no code does nothing.

**New building.** Add it to `BUILDINGS`. The phone's build menu picks it up by itself. Give it an effect by reading `v.b.yourBuilding` in `engine/`. To show it on the map, add it to `provinces` in `publicView`, to the `key` in `sync` (`public/table/scene.js`), and draw it in `public/table/build.js`.

**New plot.** Add it to `PLOTS`, then handle its `type` in `resolve` in `engine/plots.js`. Leave clues with `record` and `evidence`, or it can never be solved. The phone menu picks it up by itself.

**New decree or other action.**
1. Add a function to `DECREE`, `WORD` or `FREE` in `engine/game.js`.
2. Add the button: a decree goes in the list `D` in `PAGES.rule`. Add a sheet with the same name to `SHEETS`, and a handler to `CLICK`.
3. Teach computer lords to use it in `botTurn`, or they never will.
4. Add a test for it, including a refused bad input.

**New question to a player.** Call `ask(S, pid, {...})`. Handle the answer by `kind` in `settle`, and give computer lords an answer in `botAnswer`. Use `blocking: true` only if the season cannot continue without it.

**New ambition.** Add it to `AMBITIONS`, and its check to `checkAmbitions` in `engine/game.js`.

**News.** `tell` writes a private letter. `log` is public and appears on the big screen, so never `log` a secret. Types that also get a large card are listed in `news` in `public/table/main.js`.

## Easy to get wrong

- `S.provinces[0]` is always the capital. Much of the code relies on it.
- Some numbers are written twice, in the engine and again in `public/phone/main.js`: soldier costs, mercenary costs, feast and pardon costs, the bribe price, the 0.45 selling rate and the five house colours. Change both. The "4 seasons" text is also written out in both interfaces.
- `B.` in `scene.js` is `build.js`. `U` is the set of values shared by the map shaders.
- The phone redraws the whole page on every update. Keep temporary form values in `F`, not in the page.
- The house limit is five: colours, regions and the map layout all assume it.
- `saves/` contains everybody's secrets. Never commit it, paste it or serve it.

## Before you finish

1. `npm test` passes, with a new test for new rules.
2. `npm run balance` still finishes its games if numbers changed. Give the before and after in the pull request.
3. Try it in the browser if it can be seen. Add a computer lord to play alone.
4. Update this file, `docs/map.md` or `docs/status.md` if you made something in them untrue.
5. Keep the change to one idea. Do not reformat or tidy unrelated code.
6. Open a pull request, as described in `CONTRIBUTING.md`. It needs approval from Gabriel and one other invited person, not counting its author. Never merge it yourself.

## Context Engine (CCE)

This project uses Code Context Engine for intelligent code retrieval and
cross-session memory.

### Searching the codebase

**Use `context_search` instead of reading files directly** when exploring
the codebase, answering questions about code, or understanding how things
work. `context_search` returns the most relevant code chunks with
confidence scores instead of whole files.

When to use `context_search`:
- Answering questions about the codebase ("how does X work?", "where is Y?")
- Exploring structure or architecture
- Finding related code, functions, or patterns

Other tools:
- `expand_chunk` for full source of a compressed result
- `related_context` for what calls/imports a function
- `session_recall` to recall past decisions

### Cross-session memory

Call `session_recall("topic phrase")` before answering non-trivial questions.
Call `record_decision(decision="...", reason="...")` after making choices.
Call `record_code_area(file_path="...", description="...")` after meaningful work.

### Output style

Respond in compressed style. Drop articles (a, an, the) in prose. Use
sentence fragments over full sentences. Use short synonyms (fix not resolve,
check not investigate). Pattern: [thing] [action] [reason]. [next step].
No filler, hedging, pleasantries, trailing summaries, or restating what
the user said. One sentence if one sentence is enough.

When suggesting code changes, show only the changed lines with 3 lines of
context. Never rewrite entire files. Multiple changes in one file: show each
change separately. Never echo back unchanged code the user already has.

Code blocks, file paths, commands, error messages: always written in full.
Security warnings and destructive action confirmations: use full clarity.
