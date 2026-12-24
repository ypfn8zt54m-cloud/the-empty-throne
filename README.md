# The Empty Throne

A medieval strategy game for 2 to 5 friends around one computer. The big screen shows the map. Your phone holds your secrets.

The king is dead and left no heir. Each of you rules a land, dealt at random. Take the capital, get crowned, and survive four seasons while everyone else tries to stop you.

## Play

1. Install [Node.js](https://nodejs.org) 20 or newer.
2. Double-click `Play.cmd`, or run `npm install` once and then `npm start`.
3. Open http://localhost:4600 on the computer everyone can see.
4. Scan the code with each phone. All phones must be on the same Wi-Fi as the computer.

Pick how long a season lasts, then begin. Missing players? Add computer lords in the lobby. No phone? Open `/play` in another browser.

The host runs the game locally. Use **localhost** for the big screen so the host controls work. On a phone use the address shown by the QR code, ending in `/play`. Enter a name and house, then tap **Sit down**. Each player needs a separate device or browser profile. Reopen the same link in the same browser to reclaim your seat.

If the link does not open, check that both devices are on the same trusted network without guest isolation. Compare the address on the table with the PC's Wi-Fi IPv4 address in `ipconfig`. If Windows has multiple adapters, set `$env:LAN_IP` in PowerShell to the PC's desired IPv4 address before running `npm start`. The server uses only addresses assigned to the PC.

Use **Menu → Pause** or **Resume** on the big screen. A phone has five seconds to reconnect before it appears away. If all humans are away, play pauses until a player returns. Host pauses and loaded games still require Resume. For a new device, use **Menu → Open seat** for that player only. The first person to claim it can see that house's secrets.

The game saves in `saves/` after moves and timed events. **Back up both files together.** Each game has a private `<id>.json` with game progress and seat tokens, and a matching `<id>.land.json` with its map. Keep the save folder private. Older saves do not appear in the lobby.

Loaded games start paused. If the table warns that autosaving failed, keep the server running while it retries.

## How real time works

- All lords play at once. A season lasts 1, 2 or 3 minutes: the host chooses before the game starts. Hold the capital for four full seasons after coronation to win.
- Royal decrees and private words recharge independently, each one season after use.
- Battle plans and council votes have 20-second deadlines. If you miss one, the game uses the default shown on your phone.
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
