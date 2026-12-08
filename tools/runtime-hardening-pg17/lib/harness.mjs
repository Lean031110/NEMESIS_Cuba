/** Micro-harness de pruebas: sin dependencies externas, salida reproducible. */
import assert from 'node:assert/strict';

export function createSuite(name) {
  const results = [];
  const ctx = {
    name,
    results,
    async test(title, fn) {
      const started = Date.now();
      try {
        await fn();
        results.push({ title, status: 'pass', ms: Date.now() - started });
        console.log(`  ✓ ${title} (${Date.now() - started} ms)`);
      } catch (error) {
        results.push({ title, status: 'fail', ms: Date.now() - started, error: error.message });
        console.log(`  ✗ ${title} (${Date.now() - started} ms)`);
        console.log(`      → ${error.message}`);
        if (error && 'actual' in error && 'expected' in error) {
          try {
            console.log(`      actual:   ${JSON.stringify(error.actual)}`);
            console.log(`      expected: ${JSON.stringify(error.expected)}`);
          } catch {
            /* valores no serializables */
          }
        }
      }
    },
  };
  return ctx;
}

export { assert };
