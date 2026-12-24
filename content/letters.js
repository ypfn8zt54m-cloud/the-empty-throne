// What computer lords write to other lords. Safe to extend: one is picked at random.
// Notes go with an offer and may be 140 characters at most. {who} is a house, a person or a place.

export const NOTES = {
  ransom: ['They eat well and complain constantly. Please take them back.', 'Your blood is in my cellar. It is damp down there.', 'I am told you are fond of this one.'],
  buyback: ['Name a price if this is not enough. I want them home.', 'Send them back with all their fingers and we need not speak of it again.'],
  againstKing: ['That crown sits badly. Together we could straighten it.', 'Nobody can watch two roads at once.', 'Four seasons, and then we all kneel for good. Think quickly.'],
  againstLeader: ['House {who} is growing fat. We are what it will eat next.', 'Look at the map. Look at House {who}. Then write back.'],
  peace: ['Enough graves for one year.', 'My nobles want your head. I would rather have a quiet winter.', 'Let us both pretend it was a misunderstanding.'],
  demand: ['A small sum, and my men will forget the road to your gate.', 'You have walls to mend. I have soldiers to feed. Let us help each other.', 'Pay now. It will cost more later.'],
  sell: ['My storehouse is full and my purse is not.', 'Better price than the market, and I wash my hands.'],
  buyGrain: ['The children here have stopped playing. We need grain.', 'I would rather buy bread than bury farmers.'],
};

// The one warning before a sworn friend turns on you.
export const COLD = {
  grudge: ['The envoy of House {who} did not drink to your health.', 'House {who} has sent back your last three gifts, unopened.', 'A trader says House {who} has stopped calling you a friend.'],
  king: ['House {who} asked, politely, how long you mean to keep the crown.', 'House {who} was the only house that did not cheer for the king.'],
};

// Why an offer was refused.
export const REFUSALS = {
  price: 'The price is an insult.',
  honour: 'We have heard what your word is worth.',
  grudge: 'We have not forgotten.',
  friends: 'We have enough friends to disappoint.',
};
