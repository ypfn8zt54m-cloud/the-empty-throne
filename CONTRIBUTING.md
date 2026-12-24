# Adding your idea

Nothing goes into the game until Gabriel and one other friend approve it, so you cannot break anything by trying.

1. Send Gabriel your GitHub username and accept the invitation. Only invited people can send changes. Then make a branch with a short name, such as `event-drunk-bishop`.
2. Change something. Play it.
3. Run `npm test`. If you changed numbers, run `npm run balance` too.
4. Open a pull request and say what it adds and why it is fun.

## Using an AI assistant

Open it in the project folder and say what you want. It should read `AGENTS.md` by itself (Claude Code gets there through `CLAUDE.md`). If it seems lost, say: `Read AGENTS.md first.`

Tools that index the code, such as CCE, are welcome but optional. Keep their settings, caches and instructions out of your pull request. Instructions for your own AI go in `CLAUDE.local.md`, which git ignores. Files that run commands by themselves, such as hooks and `.mcp.json`, need Gabriel's yes first.

## The easiest start: a random event

Open `content/events.js`, copy an event and change it:

```js
{
  id: 'drunk-bishop',
  when: { season: 'Winter' },
  title: 'The bishop is on the roof',
  text: 'He is singing. He has your best wine.',
  options: [
    { label: 'Join him', effects: { clergy: 10, dread: -3 }, result: 'You remember very little of it.' },
    { label: 'Leave him up there', effects: { clergy: -12 }, risk: { chance: 0.3, effects: { honour: -6 }, result: 'He fell.' }, result: 'He came down at dawn, furious.' },
  ],
}
```

The top of that file lists every condition and effect you can use.

## House rules

- It stays realistic. No magic.
- Dark is fine. Every cruel choice should cost something.
- Betrayal must have a reason and a warning sign. Never pure luck.
- Players never see hidden numbers such as loyalty.
- Anything secret must be filtered in `engine/view.js`. The big screen must never receive it.