// Grows a land in the background, so the server keeps answering everybody meanwhile.
import { Worker, parentPort, workerData } from 'node:worker_threads';
import { growRealm } from '../engine/realm.js';
import { packLand } from '../shared/land.js';

const PATIENCE = 60_000;

// Now and then a land treats somebody unfairly. Those are thrown away. With `tries` 1 the seed gives exactly its own land.
export function fairLand(seed, n, tries = 4) {
  let best = null;
  for (let i = 0; i < tries && !best?.fair.ok; i++) {
    const land = growRealm((seed + i * 104729) % 2147483647, n);
    if (land && (!best || land.fair.ok || land.fair.score > best.fair.score)) best = land;
  }
  if (!best) throw new Error('No land could be drawn. Try again.');
  return packLand(best);
}

export const drawLand = (seed, n, tries) => new Promise((resolve, reject) => {
  const failed = () => reject(new Error('No land could be drawn. Try again.'));
  const w = new Worker(new URL(import.meta.url), { workerData: { land: { seed, n, tries } }, execArgv: [] });
  const late = setTimeout(() => { failed(); w.terminate(); }, PATIENCE);
  w.once('message', resolve);
  w.once('error', (e) => { console.error('Drawing a land failed:', e); failed(); });
  w.once('exit', () => { clearTimeout(late); failed(); }); // changes nothing when the land has already arrived
});

if (workerData?.land) parentPort.postMessage(fairLand(workerData.land.seed, workerData.land.n, workerData.land.tries));
