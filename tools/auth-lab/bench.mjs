/**
 * Benchmark de Argon2id con la configuración de producción (OWASP):
 * m=19 MiB, t=2, p=1, salida de 32 bytes.
 *
 *   node tools/auth-lab/bench.mjs [iteraciones]
 */
import { hash, verify } from '@node-rs/argon2';

const OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1, outputLen: 32 };
const iterations = Number(process.argv[2] ?? 20);

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

const hashTimes = [];
const verifyTimes = [];
let sample = '';
for (let index = 0; index < iterations; index += 1) {
  const password = `benchmark-clave-${index}-2026`;
  const start = process.hrtime.bigint();
  sample = await hash(password, OPTIONS);
  hashTimes.push(Number(process.hrtime.bigint() - start) / 1e6);

  const verifyStart = process.hrtime.bigint();
  const ok = await verify(sample, password, OPTIONS);
  verifyTimes.push(Number(process.hrtime.bigint() - verifyStart) / 1e6);
  if (!ok) {
    throw new Error('la verificación del benchmark falló');
  }
}

const summary = {
  algorithm: sample.split('$')[1],
  parameters: OPTIONS,
  iterations,
  hashMs: {
    p50: Number(percentile(hashTimes, 50).toFixed(2)),
    p95: Number(percentile(hashTimes, 95).toFixed(2)),
  },
  verifyMs: {
    p50: Number(percentile(verifyTimes, 50).toFixed(2)),
    p95: Number(percentile(verifyTimes, 95).toFixed(2)),
  },
};

console.log(JSON.stringify(summary, null, 2));
