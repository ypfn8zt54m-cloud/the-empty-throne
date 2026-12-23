// Only loaded v1 campaigns can enter this path. Finish the saved season once.
import { act, STEPS, settle, checkVictory } from './game.js';
import { botTurn, botAnswer } from './ai.js';
import { P } from './core.js';
import { askBattle, resolveBattle } from './war.js';
import { startClock } from './time.js';

export function resumeLegacy(S) {
  if (S.winner != null) startClock(S, true);
  else if (S.phase === 'turns') runBots(S);
  else if (S.phase === 'resolve') advance(S);
  else throw new Error('Unrecognized legacy game phase.');
}

export function endTurn(S) {
  S.at++;
  if (S.at < S.order.length) { runBots(S); return; }
  S.phase = 'resolve';
  S.queue = ['economy', 'march', 'battles', 'siege', 'plots', 'people', 'events', 'council', 'season'];
  advance(S);
}

export function runBots(S) {
  while (S.v === 1 && S.phase === 'turns' && P(S, S.order[S.at]).bot && S.winner == null) {
    const pid = S.order[S.at];
    botTurn(S, pid, (a) => { try { act(S, pid, a); return true; } catch { return false; } });
    if (S.phase === 'turns' && S.order[S.at] === pid) endTurn(S);
  }
}

// Runs the season one step at a time, and waits whenever players must choose.
export function advance(S) {
  for (const q of [...S.prompts]) if (P(S, q.pid).bot) settle(S, q, botAnswer(S, q));
  while (S.queue.length && S.winner == null) {
    if (S.prompts.some((q) => q.blocking)) return;
    const step = S.queue[0];
    if (step === 'battles' && S.battles.length) {
      const b = S.battles[0];
      if (!b.asked) {
        askBattle(S, b);
        for (const q of [...S.prompts]) if (P(S, q.pid).bot) settle(S, q, botAnswer(S, q));
      } else { S.battles.shift(); resolveBattle(S, b); }
      continue;
    }
    S.queue.shift();
    if (step === 'season') {
      const T = S.throne;
      if (T.king != null && S.turn > T.since && S.provinces[0].owner === T.king) T.held++;
      S.turn++;
      S.season = S.turn % 4;
      S.year = 1 + Math.floor(S.turn / 4);
      S.offers = S.offers.filter(o => S.turn - o.turn < 3);
      startClock(S, true);
      checkVictory(S);
      return;
    }
    STEPS[step](S);
    if (step === 'council') for (const q of [...S.prompts]) if (P(S, q.pid).bot) settle(S, q, botAnswer(S, q));
  }
}

// The host can move things along when somebody has gone to the toilet.
export function force(S) {
  for (const q of S.prompts.filter((x) => x.blocking)) settle(S, q, q.def);
  if (S.phase === 'turns' && !S.queue.length) endTurn(S); else advance(S);
}

