// Preloaded only by the disposable worker lab. Pause before the second checkout,
// after the prior batch has released its connection and emitted its report.
import { LifeStore } from '../../packages/game-store/dist/index.js';

let batches = 0;
const run = LifeStore.prototype.processMetabolism;
LifeStore.prototype.processMetabolism = async function (...args) {
  if (++batches === 2) {
    if (process.connected)
      await new Promise((resolve) => {
        const release = () => {
          process.off('message', release);
          process.off('disconnect', release);
          process.off('SIGTERM', release);
          resolve();
        };
        process.once('message', release);
        process.once('disconnect', release);
        process.once('SIGTERM', release);
        process.send('idle', (error) => {
          if (error) release();
        });
      });
  }
  return run.apply(this, args);
};
LifeStore.prototype.seedMetabolism = async () => {
  throw Error('lab-seed-failed');
};
