// Random events. This is the easiest place to add your own ideas.
//
// {
//   id: 'unique-name',
//   weight: 1,                         how often it comes up (default 1)
//   when: { ... },                     optional conditions, see below
//   title, text,
//   options: [{ label, effects: {...}, result: 'what happens' }]
// }
//
// Conditions: season ('Winter'), region ('coast'), minTax, minUnrest, maxGold, atWar (true/false), minTurn
// Effects:    gold, grain, iron, timber, salt, horses, honour, dread, unrest,
//             peasants, nobles, clergy, merchants, pop (percent), walls,
//             loyalty (whole court), fear (whole court), men (percent of every army),
//             sickRuler (percent chance your ruler falls ill)
// An option can also have: risk: { chance: 0.4, effects: {...}, result: '...' }

export const EVENTS = [
  {
    id: 'red-sickness', when: { minTurn: 3 }, title: 'The red sickness',
    text: 'A trader collapsed at the market with sores on his neck. By evening his whole street was coughing.',
    options: [
      { label: 'Seal the street, with everyone inside', effects: { pop: -2, dread: 10, peasants: -10 }, result: 'You could hear them for three nights. The sickness went no further.' },
      { label: 'Pay healers to go in', effects: { gold: -60, peasants: 8, pop: -4 }, result: 'Half the healers did not come back out, but people remember who sent them.' },
      { label: 'Do nothing', effects: { pop: -10, unrest: 12, sickRuler: 15 }, result: 'By the next moon the carts were full.' },
    ],
  },
  {
    id: 'comet', title: 'A torn star',
    text: 'A comet hangs over your castle. The people have decided that it means something. They are looking at you.',
    options: [
      { label: 'Call it a blessing on your house', effects: { peasants: 5, honour: 3 }, risk: { chance: 0.35, effects: { unrest: 14 }, result: 'Then a barn burned down, and they decided it was not a blessing.' }, result: 'They cheered. It cost you nothing.' },
      { label: 'Fund prayers in every church', effects: { gold: -35, clergy: 12, unrest: -5 }, result: 'The bells rang for a week and the fear passed.' },
    ],
  },
  {
    id: 'tax-collector', when: { minTax: 3 }, weight: 2, title: 'The tax collector in the well',
    text: 'Your collector went to a village with six guards. The guards came back. They say he fell into a well, twice.',
    options: [
      { label: 'Hang ten villagers', effects: { dread: 14, peasants: -14, fear: 8, unrest: -6 }, result: 'The village paid in full. Nobody spoke while they counted it.' },
      { label: 'Forgive the debt', effects: { gold: -40, peasants: 10, nobles: -6 }, result: 'Your nobles think you have gone soft.' },
      { label: 'Send another collector', effects: { unrest: 8 }, result: 'He has asked for a raise.' },
    ],
  },
  {
    id: 'deserters', when: { atWar: true }, title: 'Deserters in the barn',
    text: 'Thirty of your soldiers were found hiding. The youngest is fifteen and will not stop crying.',
    options: [
      { label: 'Hang every one of them', effects: { dread: 12, peasants: -8, fear: 6 }, result: 'Nobody else has run since.' },
      { label: 'Send them back to the line', effects: { honour: 3 }, result: 'They fight badly, but they fight.' },
      { label: 'Let them go home', effects: { peasants: 9, men: -4, nobles: -4 }, result: 'Word spread. More men went home than you had pardoned.' },
    ],
  },
  {
    id: 'silver-tongue', title: 'A banker with soft hands',
    text: 'He offers 180 gold today. He is vague about what he wants later.',
    options: [
      { label: 'Take the money', effects: { gold: 180, merchants: 4, nobles: -8 }, risk: { chance: 0.5, effects: { gold: -110, honour: -6 }, result: 'His men came to collect sooner than agreed, and brought knives.' }, result: 'He bowed very low and has not been seen since.' },
      { label: 'Throw him out', effects: { nobles: 4 }, result: 'He smiled the whole way down the stairs.' },
    ],
  },
  {
    id: 'rats', when: { season: 'Winter' }, weight: 2, title: 'Rats in the granary',
    text: 'The bottom third of your grain is moving.',
    options: [
      { label: 'Burn what is spoiled', effects: { grain: -45 }, result: 'You lost a lot of bread, but saved the rest.' },
      { label: 'Pack the rest in salt', effects: { salt: -10, grain: -10 }, result: 'Expensive. It worked.' },
      { label: 'Give the bad grain to the poor', effects: { grain: -25, peasants: -4, pop: -3, dread: 4 }, result: 'They ate it. Then they got sick, and worked out why.' },
    ],
  },
  {
    id: 'bumper', when: { season: 'Autumn' }, title: 'A golden harvest',
    text: 'The old men say they have not seen wheat this tall since the king was a boy.',
    options: [
      { label: 'Fill the granaries', effects: { grain: 80 }, result: 'The doors barely close.' },
      { label: 'Let the people keep it', effects: { grain: 20, peasants: 14, unrest: -12 }, result: 'There was dancing in every village.' },
      { label: 'Sell it abroad', effects: { gold: 110, merchants: 6 }, result: 'The ships sat low in the water.' },
    ],
  },
  {
    id: 'witch', title: 'They want a burning',
    text: 'A mob has dragged a healer to your gate. They say she soured the milk. She says the milk was old.',
    options: [
      { label: 'Give them what they want', effects: { peasants: 7, clergy: 5, honour: -8, sickRuler: 12 }, result: 'She had been the only good healer for twenty miles.' },
      { label: 'Take her under your roof', effects: { peasants: -7, clergy: -7, honour: 7 }, result: 'She does not say much. Your headaches are gone.' },
    ],
  },
  {
    id: 'bastard', title: 'A boy at the gate',
    text: 'He has your family nose. He also has a letter, and a following of angry young knights.',
    options: [
      { label: 'Welcome him to court', effects: { nobles: -8, honour: 6, loyalty: 3 }, result: 'He is good with a sword and terrible at dinner.' },
      { label: 'Pay him to disappear', effects: { gold: -70 }, result: 'He took the gold. You kept the letter.' },
      { label: 'Make him disappear', effects: { dread: 12, honour: -10, fear: 8 }, risk: { chance: 0.4, effects: { nobles: -15, unrest: 10 }, result: 'His friends found the body. Now everyone has read the letter.' }, result: 'The river was high that week.' },
    ],
  },
  {
    id: 'silver-vein', when: { region: 'highlands' }, title: 'Silver in the old shaft',
    text: 'Miners broke into a chamber that glitters. The roof is making noises.',
    options: [
      { label: 'Dig, whatever the cost', effects: { gold: 150 }, risk: { chance: 0.45, effects: { pop: -3, peasants: -14 }, result: 'You got the silver. You did not get the miners back.' }, result: 'The roof held, somehow.' },
      { label: 'Shore it up first', effects: { gold: 70, timber: -10 }, result: 'Slower, but everyone went home.' },
    ],
  },
  {
    id: 'pirates', when: { region: 'coast' }, title: 'Black sails',
    text: 'Raiders are sitting outside your harbour. They are not in a hurry.',
    options: [
      { label: 'Pay them', effects: { gold: -80, honour: -4 }, result: 'They thanked you, and asked if next year would suit.' },
      { label: 'Fight them at the docks', effects: { honour: 6, merchants: 6 }, risk: { chance: 0.4, effects: { pop: -4, gold: -60 }, result: 'They burned the docks on their way out.' }, result: 'You nailed their flag to the harbour door.' },
      { label: 'Hire them', effects: { gold: -50, dread: 8, merchants: -10, salt: 15 }, result: 'Other people\'s ships have started going missing.' },
    ],
  },
  {
    id: 'wolves', when: { region: 'deepwood', season: 'Winter' }, title: 'The wolves came in',
    text: 'They are not staying in the forest this winter. A shepherd\'s family is gone.',
    options: [
      { label: 'Lead the hunt yourself', effects: { honour: 7, peasants: 9 }, risk: { chance: 0.2, effects: { sickRuler: 100 }, result: 'You killed the big one. It got its teeth into you first.' }, result: 'The pelt is on your chair.' },
      { label: 'Offer a bounty', effects: { gold: -30, peasants: 3 }, result: 'Some of the pelts looked a lot like dogs.' },
    ],
  },
  {
    id: 'raiders', when: { region: 'marches' }, title: 'Riders from beyond the map',
    text: 'They took forty horses and left your scouts tied to a tree, naked and alive. It is an invitation.',
    options: [
      { label: 'Ride after them', effects: { horses: 18, dread: 5, nobles: 7 }, risk: { chance: 0.35, effects: { men: -6, horses: -10 }, result: 'It was an ambush. It was very obviously an ambush.' }, result: 'You came back with more horses than you lost.' },
      { label: 'Send gifts instead', effects: { gold: -45, nobles: -5 }, result: 'They sent the horses back, and a goat.' },
    ],
  },
  {
    id: 'flood', when: { region: 'riverlands', season: 'Spring' }, title: 'The river moved',
    text: 'Three villages are under water and people are sitting on roofs.',
    options: [
      { label: 'Send every boat you have', effects: { gold: -40, timber: -8, peasants: 12 }, result: 'Nearly all of them were saved. So was a very angry cow.' },
      { label: 'Save the grain first', effects: { grain: 30, pop: -4, peasants: -14 }, result: 'You will eat this winter. They will not forget it.' },
    ],
  },
  {
    id: 'strike', when: { minUnrest: 50 }, weight: 2, title: 'Nobody came to work',
    text: 'The fields are empty. The people are standing in the square, holding tools, completely silent.',
    options: [
      { label: 'Go down and speak with them', effects: { unrest: -15, peasants: 8, nobles: -5 }, risk: { chance: 0.25, effects: { sickRuler: 60, dread: -5 }, result: 'Someone threw a stone, and it did not miss.' }, result: 'You stood in the mud and listened. It helped.' },
      { label: 'Send in the cavalry', effects: { unrest: -22, peasants: -18, dread: 14, pop: -2 }, result: 'The square was washed by morning.' },
      { label: 'Promise them bread', effects: { grain: -40, unrest: -14 }, result: 'It is hard to riot with a full mouth.' },
    ],
  },
  {
    id: 'tournament', title: 'The nobles want blood, politely',
    text: 'Your knights are bored and have started hitting each other for free. A tournament would at least sell tickets.',
    options: [
      { label: 'Host a grand tournament', effects: { gold: -65, nobles: 14, loyalty: 4, honour: 4 }, result: 'Two broken arms, one engagement and a great deal of singing.' },
      { label: 'Tell them to train instead', effects: { nobles: -7 }, result: 'They trained. Loudly, outside your window.' },
    ],
  },
  {
    id: 'relic', title: 'The holy finger',
    text: 'A pilgrim is selling the finger of a saint. The clergy are very excited. It is still a bit warm.',
    options: [
      { label: 'Buy it', effects: { gold: -50, clergy: 15, peasants: 5 }, result: 'Pilgrims now queue around the chapel.' },
      { label: 'Ask whose finger it is', effects: { clergy: -9, honour: 4 }, result: 'He ran. He had all ten of his own, which raises questions.' },
    ],
  },
  {
    id: 'foreign-host', when: { maxGold: 60, minTurn: 5 }, title: 'Friends from overseas',
    text: 'A foreign prince hears you are struggling. He offers food and money. His men would only need to stay a little while.',
    options: [
      { label: 'Accept his help', effects: { gold: 150, grain: 80, unrest: 12, nobles: -10, honour: -6 }, result: 'They are eating in your hall. They have not mentioned leaving.' },
      { label: 'Refuse', effects: { honour: 6, nobles: 5 }, result: 'Hungry, but still yours.' },
    ],
  },
];

// The council meets once a year. Each law lasts until the next council.
export const LAWS = [
  { id: 'truce', title: 'The Truce of God', text: 'Anyone who starts a war this year loses twice as much honour.' },
  { id: 'no-mercenaries', title: 'Ban the free companies', text: 'No lord may hire mercenaries this year.' },
  { id: 'open-roads', title: 'Open roads', text: 'All lords earn more from trade, and spies travel more easily.' },
  { id: 'war-tax', title: 'The war tithe', text: 'Every lord pays 15 gold each season. The poorest lord receives it all.' },
  { id: 'hang-spies', title: 'Hang the spies', text: 'Plots are caught more often, and being caught costs more honour.' },
];
