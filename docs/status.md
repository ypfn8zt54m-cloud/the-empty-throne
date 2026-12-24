# Status

Last updated 2026-12-23. Keep this short, and correct it when it stops being true.

## Works

Real-time play with seasons of 1, 2 or 3 minutes, timed battles, pause and resume, and Wi-Fi phone links. The host can finish a legacy save’s last rotation before switching to real time.

Every game is fought over a new land, drawn like an old atlas. It has villages, roads, rivers and small mountains, and it moves: smoke, ships, carts, herds, sieges and battles. Lands are checked for fairness before a game begins. Older saves keep the round island in 3D.

The phone has Martin's look: the decree letter with its seal, a map for marching, a forecast of every store, warnings before food or gold runs out, and tips during the first year.

Lobby and joining by QR code, computer lords, a new land for every game, the drawn map with seasons, taxes and economy, building, armies, secret marches, burning villages, under your own banners or borrowed ones, battles with secret plans, sieges, vassals, court and hints, spies and double agents, poison, kidnapping, arson, rumours, clues and accusations, prisoners and ransom, trade, treaties, random events, the yearly council, the crown, winning, saving and loading.

Computer lords hold grudges, offer trades, ransoms, alliances and threats, learn which battle plans you like, plot when they have a reason, and close in on a new king. They warn you once before they break a pact.

## Not tested yet

- A complete game on real phones over Wi-Fi. The new phone look was only tried in phone-sized browser windows, 375 and 320 wide.
- The new phone map under a real finger, on iPhone and Android.
- The drawn map on a television larger than 1920 x 1080.
- Several people playing at once in real life. Automated tests cover the advertised LAN link, two WebSocket players, reconnecting, overlapping battles across a season boundary and a failed autosave.
- Balance between people. The numbers come from computer lords only. On the new lands, every region there wins close to its fair share.

## In the design but not built

- Founding new villages, or paying to rebuild burned ones. People come back by themselves after six quiet seasons.
- Mountains and rivers that slow armies down. Only borders count.
- Blackmail. People have secrets (`SECRETS` in `content/people.js`) and a good spymaster can reveal them, but there is nothing to do with them yet.
- Each lord seeing their own version of the map. The phone map shows only what is public, and your own camps.
- Hiding or destroying evidence. Paying to blame someone else does exist.
- Loans and foreign armies, apart from single random events.

## Being explored

- Tools that index the code so AI assistants use fewer tokens.
