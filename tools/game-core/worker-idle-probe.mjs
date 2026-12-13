// Preloaded only by the disposable worker lab. Pause before the second checkout,
// after the prior batch has released its connection and emitted its report.
import { once } from 'node:events';
import { LifeStore } from '../../packages/game-store/dist/index.js';

let batches = 0;
const run = LifeStore.prototype.processMetabolism;
LifeStore.prototype.processMetabolism = async function (...args) {
  if (++batches === 2) {
    const resume = once(process, 'message');
    process.send('idle');
    await resume;
  }
  return run.apply(this, args);
};
LifeStore.prototype.seedMetabolism = async () => {
  throw Error('lab-seed-failed');
};
