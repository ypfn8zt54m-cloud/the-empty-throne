# The Empty Throne: guide for AI assistants

Read this file first. It is meant to replace reading the whole codebase: find your task in "Where to change things", open only those files, and search for the symbol names given here.

- Working on the map, on the big screen or the phone? Also read `docs/map.md`.
- Want to know what is missing or untested? Read `docs/status.md`.
- Why the game is the way it is: `GAME_DESIGN.md`. Items marked "(proposed)" were never confirmed by Gabriel, the owner.
- Working on the phone screen? Start with the `public/phone/` rows below. Its look comes from Martin's demo in `docs/phone-redesign.html`. `CLAUDE_HANDOFF.md` explains that demo, and how the real-time version came about. It is a snapshot: where it disagrees with this file, this file wins.

## What this is

A medieval strategy game for 2 to 5 friends in one room. One computer runs the server and shows a map on a big screen, drawn like an old atlas. Every game is fought over a new land. Each player's phone is a private screen that shows their secrets and sends their orders. The king is dead: take the capital, be crowned, survive four seasons.

Plain JavaScript ES modules, Node 20+, no build step, no framework, no TypeScript. Dependencies: `three`, `ws`, `qrcode` and three font packages. Ask Gabriel before adding another.

## Commands

| Command | What it does |
|---|---|
| `npm install` then `npm start` | Runs the game. Big screen at http://localhost:4600, phone at http://localhost:4600/play |
| `npm test` | Rules, secrecy, saves, server. Takes seconds. Must pass before a pull request |
| `npm run balance` | Plays 1200 games between computer lords on 48 new lands, in about 25 seconds. Run it after changing any number. `-- --lands=20`, `-- --games=50` and `-- --island` change what it plays |

Set the `PORT` and `SAVES` environment variables to run a second copy without touching the real saves. Restart the server after editing `engine/`, `content/`, `shared/` or `server/`. Browser files only need a page reload.

## How it fits together

```
phone  --{t:'act', a:{type:...}}-->  server/index.js  -->  act(S, pid, a) in engine/game.js
phone  <--{t:'state', pub, me}-----  privateView(S, pid) \
table  <--{t:'state', pub}---------  publicView(S)        } engine/view.js
```

- The land is drawn once, on the server, when the host begins. Every screen fetches the same one from `/land.json`. `S` keeps only its seed, its title and the provinces.
- `S` is the entire game state: plain JSON, saved as is to `saves/`. No classes, functions, Dates, Maps or Sets inside it.
- The server owns the truth. Browsers only draw what they receive and send requests.
- The game runs in real time. Nobody has a turn: all lords act at once. `S.now` is played time in milliseconds, and `S.turn` counts seasons.
- The host picks how long a season lasts (`SEASON_MINUTES` in `content/rules.js`). It is saved as `S.seasonMs`. Always use that, never a fixed number.
- Anything that takes time carries its own deadline, such as `due`, `expires` or `winAt`. `nextDueAt` in `engine/time.js` finds the next one, and `advanceTo` in `engine/game.js` handles them in order: answers, economy, marches, battles, sieges, plots, people, events, council, victory, bots. A new kind of deadline must be added to `nextDueAt`, and moved or cleared once handled, or the clock stops with an error.
- The engine never reads the real clock. `server/index.js` calls `advanceTo`, and pauses when everybody has left.
- Actions live in three tables in `engine/game.js`: `FREE` (any time), `WORD` (about one person) and `DECREE` (the big moves). Words and decrees recharge separately, each one season after use.
- `engine/legacy.js` and every `S.v === 1` check exist only to finish old turn-based saves. Do not build on them.

## Files

| File | Job | Look for |
|---|---|---|
| `content/events.js` | Random events and council laws | `EVENTS`, `LAWS`. The format is explained at the top |
| `content/rules.js` | Prices, buildings, plots, tactics, ambitions, raids | `TAX`, `BUILDINGS`, `PLOTS`, `TACTICS`, `AMBITIONS`, `RAID` |
| `content/people.js` | Names, roles, traits, wants, hint texts | `ROLES`, `TRAITS`, `WANTS`, `HINTS` |
| `engine/core.js` | Helpers used by all rules | `rand`, `chance`, `pick`, `tell`, `log`, `ask`, `feel`, `wrong`, `record`, `makeNpc` |
| `engine/game.js` | Setup, actions, seasons, economy | `createGame`, `act`, `advanceTo`, `settle`, `STEPS`, `books`, `forecast`, `applyEffects` |
| `engine/realm.js` | Grows a new land from a seed: coast, mountains, rivers, borders, villages, roads, and who starts where | `growRealm`, `SHAPES`, `fairness` |
| `engine/time.js` | Deadlines and the length of a season | `startClock`, `nextDueAt`, `DECISION` |
| `engine/legacy.js` | Finishes old turn-based saves | `resumeLegacy` |
| `engine/war.js` | Marching, battles, sieges, capture, crowning | `moveArmies`, `resolveBattle`, `runSieges`, `takeProvince`, `crown` |
| `engine/raid.js` | Villages: burning them, what that costs the land, and people coming back | `settleVillages`, `ride`, `burn`, `waste`, `resettle` |
| `engine/plots.js` | Spies, poison, clues, investigations | `runPlots`, `spyReports`, `hint`, `investigate` |
| `engine/ai.js` | Computer lords: war, plots, answers | `botTurn`, `weigh` (where to march), `ravage` (raids), `plan` (battles), `scheme` (plots), `botAnswer` |
| `engine/envoy.js` | Computer lords: offers and broken oaths | `bargain`, `botOffer`, `cooling` |
| `content/letters.js` | What computer lords write | `NOTES`, `COLD`, `REFUSALS` |
| `engine/view.js` | Decides who may know what | `publicView`, `privateView` |
| `server/index.js` | Web server, clock, seats, saving | `HANDLERS`, `HOST`, `MOUNTS`, `tick`, `findLand`, `settled` |
| `server/land.js` | Draws a land in the background, and throws away unfair ones | `drawLand`, `fairLand` |
| `server/lan.js` | Finds the Wi-Fi address for the join code | `lanAddress` |
| `shared/land.js` | The land as it travels to the screens and into the save | `packLand`, `unpackLand`, `cellOf` |
| `shared/world.js` | Regions and marching routes. Also the round island of older saves | `REGIONS`, `findPath`, `makeWorld` |
| `shared/emblems.js` | Shield emblems | `EMBLEMS`, `shieldSVG` |
| `public/phone/main.js` | Phone: connection, drawing, joining, taps | `draw`, `openSheet`, `openDecree`, `CLICK` (buttons) |
| `public/phone/pages.js` | Phone: the five tabs, warnings and first tips | `PAGES`, `TIPS`, `warnings`, `promptCard` |
| `public/phone/sheets.js` | Phone: pop-ups, except decrees | `SHEETS` |
| `public/phone/letter.js` | Phone: the royal decree letter and its seal | `TYPES`, `WRITE`, `trouble`, `seal` |
| `public/phone/map.js` | Phone: the small ink map, which scrolls sideways | `map`, `tapped`, `fetchLand`, `unroll` |
| `public/phone/art.js` | Phone: icons, faces of opinion, animations | `ICONS`, `faces`, `pressSeal` |
| `public/phone/common.js` | Phone: shared state and helpers | `G`, `act`, `toast`, `esc` |
| `public/clock.js` | Countdowns on both screens | `timer`, `syncClock` |
| `public/connection.js` | Reconnecting, on both screens | `connectGame` |
| `public/phone/portrait.js` | Draws faces as SVG | `portrait` |
| `public/table/main.js` | Big screen: lobby, panels, news cards | `render`, `hud`, `news` |
| `public/table/*.js` (others) | The drawn map, and the 3D table of the lobby and of older saves | see `docs/map.md` |

## Rules that must not be broken

1. **Secrets.** Anything secret passes through `engine/view.js`, and `publicView` must never contain it. Everyone is on the same Wi-Fi and can open the browser tools. Never send whole NPC or army objects.
2. **Loyalty and fear are never shown as numbers**, only through the hint texts.
3. **Randomness** inside `engine/` comes only from `rand(S)` and its helpers, never `Math.random()`, so that saves and tests replay exactly.
4. **Never trust the phone.** Validate every field with `int`, `own`, `mine`, `other` and `need`. Check everything before changing `S`: a thrown error does not undo changes already made. Errors for players are plain `Error` with a readable sentence.
5. **Escape names.** Players type their own names. Wrap them in `esc()` in any HTML.
6. **Saves.** Give new fields in `S` a safe fallback when missing, or old saves break.
7. **Computer lords do not cheat.** They may use only what a person in that seat could see or work out. They never read who is behind a plot, who is loyal at another court, or where a hidden army is going. They judge by `grudge`, public news, letters and clues.
8. **Tone.** Realistic, no magic. Dark is welcome, but cruelty has a price. Betrayal always has a cause and a warning sign, never pure luck.
9. **Wording.** Short, plain, dry sentences. No numbers where a hint will do.

## Where to change things

**New random event.** Add an entry to `EVENTS` in `content/events.js`. Nothing else is needed. If a player does not answer in time the first option happens, so put a harmless one first, or name another in `fallback` in the `events` step. A new kind of effect goes in `applyEffects`, and a new condition goes in the `events` step, both in `engine/game.js`.

**New law.** Add it to `LAWS`, then make it do something: search `S.law?.id` in `engine/` for examples. A law with no code does nothing.

**New building.** Add it to `BUILDINGS`. The phone's build menu picks it up by itself. Give it an effect by reading `v.b.yourBuilding` in `engine/`. To show it on the map, add it to `provinces` in `publicView`, and draw it in `builtYards` and `drawYard` in `public/table/towns.js`.

**New plot.** Add it to `PLOTS`, then handle its `type` in `resolve` in `engine/plots.js`. Leave clues with `record` and `evidence`, or it can never be solved. The phone menu picks it up by itself.

**New decree or other action.**
1. Add a function to `DECREE`, `WORD` or `FREE` in `engine/game.js`.
2. Add the button. A decree goes in `TYPES` and `WRITE` in `public/phone/letter.js`, and needs nothing else. Anything else gets a button in `PAGES` or `SHEETS`, and a handler in `CLICK`.
3. Teach computer lords to use it in `botTurn`, or they never will.
4. Add a test for it, including a refused bad input.

**New question to a player.** Call `ask(S, pid, {...})`. Handle the answer by `kind` in `settle`, and give computer lords an answer in `botAnswer`. Set `def` to what happens if they never answer: the first option by default. Every question has a deadline, and the game never waits for anyone.

**New ambition.** Add it to `AMBITIONS`, and its check to `checkAmbitions` in `engine/game.js`.

**Something new that hurts another house.** Call `wrong(S, victim, by, amount)` when the victim finds out, never before. Computer lords choose their enemies from it. Breaking a pact takes a warning first: see `cooling`, and the test that checks it.

**What a computer lord writes.** Add a line to `content/letters.js`. Nothing else is needed.

**News.** `tell` writes a private letter. `log` is public and appears on the big screen, so never `log` a secret. Types that also get a large card are listed in `news` in `public/table/main.js`.

## Easy to get wrong

- `S.provinces[0]` is always the capital. Much of the code relies on it.
- Some numbers are written twice, in the engine and again in `public/phone/`: soldier, mercenary, feast and pardon costs (`letter.js`), the bribe price (`pages.js`), gift and persuasion costs (`sheets.js`), the 0.45 selling rate (`main.js` and `sheets.js`) and the five house colours (`main.js`). Change both. The "4 seasons" text is also written out in both interfaces.
- `pub.seed` is the seed of the land, which everybody may know. `S.seed` is another number, and it would give away every secret and every roll. Never send it.
- A drawn land is kept in `saves/<id>.land.json`. If that file is lost, the land is grown again from its seed, so changing `engine/realm.js` means such a save cannot be opened.
- The phone waits with a redraw while the map moves under a finger. After writing any HTML with a map in it, call `unroll()`.
- `B.` in `scene.js` is `build.js`. `U` is the set of values shared by the map shaders.
- Timers belong in `timer()`, which updates by itself. Do not redraw a page or the map to move a clock.
- The phone redraws the whole page on every update. Keep temporary form values in `G.F`, not in the page. While ink or wax is moving `G.busy` stops the redraw, so always clear it in a `finally`.
- An open pop-up covers everything outside `<dialog id="sheet">`. That is why `openSheet` moves the toast into it.
- `books` in `engine/game.js` feeds both the season and the phone's `forecast`. Change income or food there, not in `economy`, or the forecast will lie.
- The house limit is five: colours, regions and the map layout all assume it.
- `n.captiveOf` can be a secret. After a kidnapping, `missing(S, n)` in `engine/core.js` is true until the captor is proven guilty or offers a ransom. Check it before telling anyone who holds a prisoner.
- A raid is a `march` with a village in `raid`. Under borrowed banners the raider is a secret: `burnt.by` and the news name whose banners were seen, and only `S.truths` knows better.
- `S.provinces[].villages` is missing in saves from before the drawn lands. Go through `standing` and `waste`, which allow for that.
- `saves/` contains everybody's secrets. Never commit it, paste it or serve it.

## Before you finish

1. `npm test` passes, with a new test for new rules.
2. `npm run balance` still finishes its games if numbers or computer lords changed. Give the before and after in the pull request.
3. Try it in the browser if it can be seen. Add a computer lord to play alone.
4. Update this file, `docs/map.md` or `docs/status.md` if you made something in them untrue.
5. Keep the change to one idea. Do not reformat or tidy unrelated code.
6. Open a pull request, as described in `CONTRIBUTING.md`. It needs approval from Gabriel and one other invited person, not counting its author. Never merge it yourself.

## Optional: Code Context Engine (CCE)

Some contributors use CCE to search the code with fewer tokens. Nobody has to. If you have its `context_search` tool, use it to explore. If not, search and read files as usual.

`cce init` writes its own instructions into this file and `CLAUDE.md`. Leave those out of your commits: they reach everybody's AI, including the ones without CCE.
