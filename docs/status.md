# Status

Last updated 2026-12-24. Keep this short, and correct it when it stops being true.

## Works

Real-time play with seasons of 1, 2 or 3 minutes, timed battles, pause and resume, and Wi-Fi phone links. The host can finish a legacy save’s last rotation before switching to real time.

The phone has Martin's look: the decree letter with its seal, a map for marching, a forecast of every store, warnings before food or gold runs out, and tips during the first year.

Lobby and joining by QR code, computer lords, the 3D map with villages and seasons, taxes and economy, building, armies, secret marches, burning villages under your own banners or borrowed ones, battles with secret plans, sieges, vassals, court and hints, spies and double agents, poison, kidnapping, arson, rumours, clues and accusations, prisoners and ransom, trade, treaties, random events, the yearly council, the crown, winning, saving and loading.

Computer lords hold grudges, offer trades, ransoms, alliances and threats, learn which battle plans you like, plot when they have a reason, and close in on a new king. They warn you once before they break a pact.

## Not tested yet

- A complete game on real phones over Wi-Fi. The new phone look was only tried in phone-sized browser windows, 375 and 320 wide.
- Several people playing at once in real life. Automated tests cover the advertised LAN link, two WebSocket players, reconnecting, overlapping battles across a season boundary and a failed autosave.
- Balance between people. The numbers come from computer lords only. Lords from the marches win most often there: about 4 games in 10.

## In the design but not built

- Founding new villages, or paying to rebuild burned ones. People come back by themselves after six quiet seasons.
- Blackmail. People have secrets (`SECRETS` in `content/people.js`) and a good spymaster can reveal them, but there is nothing to do with them yet.
- Each lord seeing their own version of the map. The phone map shows only what is public, and your own camps.
- Hiding or destroying evidence. Paying to blame someone else does exist.
- Loans and foreign armies, apart from single random events.

## Being explored

- Generating the 3D map from real data. Start with `docs/map.md`.
- Tools that index the code so AI assistants use fewer tokens.
