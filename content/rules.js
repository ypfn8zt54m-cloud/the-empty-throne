// Numbers and lists that shape the balance of the game.

export const TAX = [
  { label: 'None', per1000: 0, unrest: -14, peasants: 78 },
  { label: 'Low', per1000: 4, unrest: -5, peasants: 66 },
  { label: 'Fair', per1000: 7, unrest: 4, peasants: 55 },
  { label: 'Heavy', per1000: 10.5, unrest: 20, peasants: 34 },
  { label: 'Crushing', per1000: 14.5, unrest: 40, peasants: 12 },
];
export const RATIONS = [
  { label: 'Half', eat: 0.6, unrest: 18, peasants: -18 },
  { label: 'Normal', eat: 1, unrest: 0, peasants: 0 },
  { label: 'Generous', eat: 1.35, unrest: -10, peasants: 10 },
];
export const PAY = [
  { label: 'Poor', cost: 0.6, morale: 38 },
  { label: 'Fair', cost: 1, morale: 62 },
  { label: 'Rich', cost: 1.6, morale: 82 },
];

export const BUILDINGS = {
  walls: { label: 'Walls', gold: 90, timber: 14, max: 4, text: 'Much harder to storm or starve.' },
  farms: { label: 'Farms', gold: 55, timber: 8, max: 3, text: 'A bigger harvest.' },
  workshop: { label: 'Workshop', gold: 65, timber: 10, max: 3, text: 'More of what this land produces.' },
  market: { label: 'Market', gold: 75, timber: 8, max: 3, text: 'Gold every season.' },
  church: { label: 'Church', gold: 60, timber: 8, max: 2, text: 'Calmer people and happier clergy.' },
  watchtower: { label: 'Watchtowers', gold: 45, timber: 10, max: 2, text: 'Spot armies and strangers sooner.' },
  barracks: { label: 'Barracks', gold: 80, timber: 12, max: 2, text: 'Better trained soldiers.' },
};

export const PLOTS = {
  recruit: { label: 'Turn someone into your spy', cost: 40, turns: 1, needsNpc: true, base: 0.45, text: 'They will report to you every season. If they are loyal, they may tell their lord.' },
  poison: { label: 'Poison someone', cost: 70, turns: 2, needsNpc: true, base: 0.34, text: 'Slow to arrange. Can kill anyone at that court, even the ruler.' },
  kidnap: { label: 'Kidnap someone', cost: 60, turns: 2, needsNpc: true, base: 0.36, text: 'They end up in your dungeon. Ransom them, or worse.' },
  burn: { label: 'Burn their granaries', cost: 35, turns: 1, base: 0.5, text: 'Cruellest just before winter.' },
  rumour: { label: 'Spread lies about them', cost: 25, turns: 1, base: 0.62, text: 'Their people grow restless and their court grows cold.' },
};

// Each battle plan beats two others.
export const TACTICS = {
  charge: { label: 'Cavalry charge', beats: ['volley', 'ambush'], text: 'Beats volleys and ambushes', good: ['marches', 'riverlands'] },
  shield: { label: 'Shield wall', beats: ['charge', 'ambush'], text: 'Beats charges and ambushes', good: ['highlands', 'coast'] },
  volley: { label: 'Arrow volleys', beats: ['shield', 'feint'], text: 'Beats shield walls and false retreats', good: ['deepwood', 'highlands'] },
  feint: { label: 'False retreat', beats: ['charge', 'shield'], text: 'Beats charges and shield walls', good: ['marches', 'coast'] },
  ambush: { label: 'Ambush', beats: ['volley', 'feint'], text: 'Beats volleys and false retreats', good: ['deepwood', 'highlands'] },
};

export const AMBITIONS = [
  { id: 'land', text: 'Hold four territories at once.' },
  { id: 'rich', text: 'Have 600 gold in your treasury.' },
  { id: 'butcher', text: 'Win three battles.' },
  { id: 'spider', text: 'Have three spies in other courts at once.' },
  { id: 'jailer', text: 'Hold two prisoners at once.' },
  { id: 'saint', text: 'Reach 85 honour.' },
  { id: 'monster', text: 'Reach 75 dread.' },
  { id: 'fortress', text: 'Raise your castle walls to level 4.' },
];

// Raids on villages. One village burns for every `men` riders, `most` at the most. `town` is what the town itself is worth
// beside its villages, whose sizes run from 1 to 3. `mask` is the chance that borrowed banners are believed.
export const RAID = {
  least: 100, men: 500, most: 3, seasons: 6, mask: 0.85, town: { capital: 14, home: 10, wild: 5 },
  loot: { farming: { gold: 8, grain: 14 }, mill: { gold: 8, grain: 14 }, herding: { gold: 8, grain: 5, horses: 2 }, fishing: { gold: 8, grain: 5, salt: 3 }, logging: { gold: 8, timber: 5 }, mining: { gold: 10, iron: 3 } },
};

export const PRICES = { grain: 1.4, iron: 5, timber: 3.5, salt: 4, horses: 6 };
// How long a season lasts in real minutes. The host picks one in the lobby.
export const SEASON_MINUTES = { choices: [1, 2, 3], usual: 2 };
export const THRONE_SEASONS = 4;
export const MAX_LEVY = 0.14;
