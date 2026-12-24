import { Worker, parentPort, workerData } from 'node:worker_threads';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { makeWorld } from '../shared/world.js';
import { matchesLand, packLand } from '../shared/land.js';

// Keep socket handling and heartbeats responsive during layout retries.
if (workerData?.terrain) {
  const { seed, n } = workerData.terrain;
  parentPort.postMessage(JSON.stringify(packLand(makeWorld(seed, n))));
}

export function drawLand(seed, n) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), {
      workerData: { terrain: { seed, n } }, execArgv: [],
    });
    const fail = () => reject(new Error('Could not generate the map. Try again.'));
    const timer = setTimeout(() => { fail(); worker.terminate(); }, 60000);
    let delivered = false;
    worker.once('message', (text) => { delivered = true; resolve(text); });
    worker.once('error', (error) => { console.error('Map generation failed:', error); fail(); });
    worker.once('exit', () => { clearTimeout(timer); if (!delivered) fail(); });
  });
}

export const landHash = (text) => createHash('sha256').update(text).digest('hex');

// A missing or damaged companion can be recovered only if the regenerated
// bytes match the original map. A changed generator must never swap in new land.
export async function restoreLand(file, save) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw new Error('Cannot read the saved map.'); }
  const stored = text != null && landHash(text) === save.landHash;
  if (!stored) text = await drawLand(save.state.landSeed, save.state.n);
  if (landHash(text) !== save.landHash || !matchesLand(JSON.parse(text), save.state)) {
    throw new Error('The terrain does not match this save. Restore its original .land.json file.');
  }
  return { text, hash: save.landHash, stored };
}
