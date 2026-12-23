# The Empty Throne

A medieval strategy game for 2 to 5 friends around one computer. The big screen shows the map. Your phone holds your secrets.

The king is dead and left no heir. Each of you rules a land, dealt at random. Take the capital, get crowned, and survive four seasons while everyone else tries to stop you.

## Play

1. Install [Node.js](https://nodejs.org) 20 or newer.
2. Double-click `Play.cmd`, or run `npm install` once and then `npm start`.
3. Open http://localhost:4600 on the computer everyone can see.
4. Scan the code with each phone. All phones must be on the same Wi-Fi as the computer.

Missing players? Add computer lords in the lobby. No phone? Open `/play` in another browser.

If phones cannot connect, Windows is probably blocking them. Allow Node.js for both private and public networks in Windows Firewall settings, and avoid guest Wi-Fi.

The game saves after every move into `saves/`. Saves contain everyone's secrets, so do not peek.

## How a turn works

- One turn is one season. When everybody has played, the season happens: harvest, marches, battles, sieges, plots.
- You get **one royal decree** (build, raise soldiers, march, plot, feast, open the granaries, hire mercenaries) and **one private word** with somebody at your court.
- Taxes, rations, soldiers' pay, trading and treaties are free, at any time.
- Marching takes a season per territory. Nobody is told, but clues reach the target as you get closer.
- You never see how loyal anyone is. Watch what they do.

## Where things are

| Folder | What it holds |
|---|---|
| `content/` | Events, people, buildings, plots, numbers. The easiest place to add ideas |
| `engine/` | The rules. No graphics, no network |
| `server/` | Runs the table, phones and saves |
| `public/table/` | The 3D map on the big screen |
| `public/phone/` | The private phone screen |
| `shared/` | Map layout and emblems, used by all of the above |

`npm test` checks the rules. `npm run balance` plays 160 computer games and shows who wins and how.
See [CONTRIBUTING.md](CONTRIBUTING.md) to add your own ideas. AI assistants should start with [AGENTS.md](AGENTS.md).