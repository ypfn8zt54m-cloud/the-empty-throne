# Status

Last updated 2026-12-23. Keep this short, and correct it when it stops being true.

## Works

Real-time play with seasons of 1, 2 or 3 minutes, timed battles, pause and resume, and Wi-Fi phone links. The host can finish a legacy save’s last rotation before switching to real time.

Lobby and joining by QR code, computer lords, the 3D map with seasons, taxes and economy, building, armies, secret marches, battles with secret plans, sieges, vassals, court and hints, spies and double agents, poison, kidnapping, arson, rumours, clues and accusations, prisoners and ransom, trade, treaties, random events, the yearly council, the crown, winning, saving and loading.

## Not tested yet

- A real phone over Wi-Fi. So far only a phone-sized browser window was used.
- Several people playing at once in real life. Automated tests cover the advertised LAN link, two WebSocket players, reconnecting, overlapping battles across a season boundary and a failed autosave.
- Balance between people. The numbers come from computer lords only.

## In the design but not built

- The new phone look. `docs/phone-redesign.html` is a demo with made-up numbers.
- Blackmail. People have secrets (`SECRETS` in `content/people.js`) and a good spymaster can reveal them, but there is nothing to do with them yet.
- A map on the phone.
- Hiding or destroying evidence. Paying to blame someone else does exist.
- Loans and foreign armies, apart from single random events.

## Being explored

- Generating the 3D map from real data. Start with `docs/map.md`.
- Tools that index the code so AI assistants use fewer tokens.
