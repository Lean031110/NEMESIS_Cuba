// Preloaded only by the disposable worker lab. Pause before the second checkout,
// after the prior batch has released its connection and emitted its report.
import { LifeStore } from '../../packages/game-store/dist/index.js';

let batches = 0;
const run = LifeStore.prototype.processMetabolism;
LifeStore.prototype.processMetabolism = async function (...args) {
  if (++batches === 2) {
    await new Promise((resolve) => {
      if (!process.connected) return resolve();
      function release() {
        process.off('message', message);
        process.off('disconnect', release);
        resolve();
      }
      function message(value) {
        if (value === 'resume') release();
      }
      process.on('message', message);
      process.once('disconnect', release);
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
