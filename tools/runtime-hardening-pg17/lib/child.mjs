import { spawn } from 'node:child_process';
import path from 'node:path';

const WORKER_PATH = path.resolve(import.meta.dirname, '..', 'workers', 'crash-worker.mjs');

export function spawnCrashWorker(
  env,
  { mode, worldId, owner = 'crash-worker', marker = '', leaseMs = '', nowMs = '' },
) {
  return spawn(process.execPath, [WORKER_PATH], {
    env: {
      ...process.env,
      MODE: mode,
      WORLD_ID: worldId,
      OWNER: owner,
      MARKER: marker,
      LEASE_MS: String(leaseMs),
      NOW_MS: String(nowMs),
      PGHOST: env.server.host,
      PGPORT: String(env.server.port),
      PGDATABASE: env.database,
      // El servicio de CI exige SCRAM; el cluster local usa trust y no
      // define password. Sin esto, los hijos fallaban solo en el servidor
      // con autenticacion por password.
      ...(env.server.password === undefined ? {} : { PGPASSWORD: env.server.password }),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

export function waitForTag(child, tag, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    let buffer = '';
    let settled = false;
    const finish = (fn, arg) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.stdout.off('data', onData);
      child.stderr.off('data', onErr);
      fn(arg);
    };
    const timer = setTimeout(
      () => finish(reject, new Error(`timeout esperando ${tag}; buffer=${JSON.stringify(buffer)}`)),
      timeoutMs,
    );
    const onData = (chunk) => {
      buffer += chunk.toString();
      if (buffer.includes(tag)) finish(resolve);
    };
    const onErr = (chunk) => process.stderr.write(`[child stderr] ${chunk}`);
    child.stdout.on('data', onData);
    child.stderr.on('data', onErr);
    child.on('exit', (code, sig) => {
      if (!buffer.includes(tag)) {
        finish(
          reject,
          new Error(
            `el hijo termin\u00f3 antes de ${tag} (code=${code} sig=${sig}); buffer=${JSON.stringify(buffer)}`,
          ),
        );
      }
    });
  });
}

export function killHard(child) {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve();
      return;
    }
    child.on('exit', () => resolve());
    child.kill('SIGKILL');
  });
}
