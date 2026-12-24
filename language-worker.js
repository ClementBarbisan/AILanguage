// Trains in the background so the page stays responsive.
import { parentPort, workerData } from 'node:worker_threads';
import { Mind, TESTS, agreement, makeSounds, train, understood } from './language.js';

const { saved, seconds, mode, newborn } = workerData;
const sounds = mode === 'fresh' || !saved ? makeSounds() : saved[0].sounds;
const minds = mode === 'fresh' || !saved ? [new Mind(sounds), new Mind(sounds)] : saved.map((m) => Mind.from({ ...m, sounds }));
const before = saved && mode !== 'fresh' ? Mind.from(saved[0]) : null;
if (mode === 'newborn') minds[newborn] = new Mind(sounds, Math.random, true);
train(minds, { seconds, onProgress: (progress) => parentPort.postMessage({ progress }) });
const score = (kind) => understood(minds, TESTS[kind], 1000);
parentPort.postMessage({
  minds: JSON.parse(JSON.stringify(minds)),
  result: { known: score('known'), fresh: score('fresh'), deep: score('deep'), agreement: agreement(...minds), kept: before ? agreement(before, minds[0]) : null },
});
