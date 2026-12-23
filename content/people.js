// Names, personalities and hints for important characters. Safe to extend.

export const MEN = ['Aldric', 'Osric', 'Bertram', 'Corwin', 'Godfrey', 'Hugh', 'Leofric', 'Mathis', 'Odo', 'Perrin', 'Roland', 'Simon', 'Theobald', 'Ulric', 'Wystan', 'Anselm', 'Baldwin', 'Conrad', 'Drogo', 'Edric', 'Fulk', 'Gerold', 'Humphrey', 'Isembard', 'Lambert', 'Milo', 'Norbert', 'Rainald', 'Tancred', 'Walter'];
export const WOMEN = ['Adela', 'Beatrix', 'Cecily', 'Edith', 'Emmeline', 'Gisela', 'Hawise', 'Isolde', 'Joan', 'Margery', 'Matilda', 'Orabel', 'Petronilla', 'Rohese', 'Sibyl', 'Agnes', 'Blanche', 'Clemence', 'Eleanor', 'Godiva', 'Heloise', 'Ida', 'Mabel', 'Philippa', 'Yolande'];
export const EPITHETS = ['the Grey', 'Half-Hand', 'the Quiet', 'Blackwood', 'of the Mire', 'Crowe', 'the Elder', 'Vane', 'Thorne', 'Marsh', 'the Red', 'Ashdown', 'Hollis', 'the Lame', 'Wolfe', 'Penhallow', 'Strake', 'Gaunt', 'Fairweather', 'the Scarred', 'Loxley', 'Mortain', 'Sele', 'Kestrel', 'Dray'];

export const ROLES = {
  general: { title: 'General', plural: 'leads your armies' },
  spymaster: { title: 'Spymaster', plural: 'runs your plots and catches others' },
  steward: { title: 'Steward', plural: 'fills your treasury' },
  chaplain: { title: 'Chaplain', plural: 'keeps the clergy calm' },
  chancellor: { title: 'Chancellor', plural: 'speaks for you abroad' },
  physician: { title: 'Physician', plural: 'guards your cup and your health' },
  champion: { title: 'Champion', plural: 'guards your body' },
};

// loyal / fear: how they lean. Other keys are read by the engine.
export const TRAITS = {
  brave: { loyal: 4, fear: -15, war: 1 },
  greedy: { loyal: -8, bribe: 18 },
  pious: { loyal: 3, clergy: 1 },
  cruel: { loyal: -4, fear: -5, war: 1 },
  honest: { loyal: 10, bribe: -25 },
  ambitious: { loyal: -10, bribe: 10 },
  cowardly: { loyal: -3, fear: 20 },
  steadfast: { loyal: 18, bribe: -30 },
  paranoid: { loyal: -6, guard: 1 },
  drunkard: { loyal: 0, bribe: 8, skill: -1 },
  charming: { loyal: 2, court: 1 },
  cunning: { loyal: -3, plot: 1 },
};

export const WANTS = {
  gold: { text: 'talks a great deal about money', gift: 14, praise: 2 },
  glory: { text: 'wants songs sung about them', gift: 5, praise: 12 },
  safety: { text: 'worries about who will protect them', gift: 7, praise: 6 },
  revenge: { text: 'has an old grudge and a long memory', gift: 6, praise: 5 },
  faith: { text: 'asks why the chapel roof still leaks', gift: 9, praise: 6 },
  respect: { text: 'notices every time they are interrupted', gift: 4, praise: 13 },
};

export const SECRETS = [
  'owes a ruinous debt to foreign bankers',
  'keeps a second family in another town',
  'has been skimming from the treasury',
  'once killed a man and let another hang for it',
  'does not believe a word of the scripture',
  'is dying, and has told nobody',
  'forged the papers proving their noble birth',
  'fled from the last battle they fought in',
];

// Players never see loyalty numbers, only these.
export const HINTS = {
  devoted: ['would follow you into the sea', 'defends your name when you are not in the room', 'stays long after the candles are out, working for you', 'named their newborn after you'],
  warm: ['laughs easily at your table', 'gives honest advice, even when you dislike it', 'greets you before you greet them', 'has been in good spirits lately'],
  cool: ['is polite, and nothing more', 'answers your questions and asks none', 'left the last feast early', 'has stopped offering opinions'],
  cold: ['avoids your eyes lately', 'goes quiet when you enter', 'was overheard cursing in the stables', 'has been sending their valuables to a cousin'],
  hateful: ['smiles at you a moment too long', 'has not eaten at your table in weeks', 'dismissed your servant and hired their own', 'keeps a packed saddle by the door'],
  afraid: ['flinches when you raise your voice', 'agrees with everything you say', 'has started sleeping behind a barred door', 'spills their wine when you look over'],
  spy: ['was seen writing letters late at night', 'has new boots nobody remembers buying', 'asked an odd question about your garrison', 'met a stranger behind the chapel'],
};
