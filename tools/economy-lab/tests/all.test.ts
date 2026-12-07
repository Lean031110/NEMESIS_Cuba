/**
 * Punto de entrada de la suite.
 *
 * Node ejecuta TypeScript nativamente; este archivo importa todos los grupos
 * para que `node --test tests/all.test.ts` los registre en un solo proceso.
 */

import './unit/money.test.ts';
import './unit/ledger.test.ts';
import './unit/domain.test.ts';
import './unit/modules.test.ts';
import './unit/audit.test.ts';
import './property/invariants.test.ts';
import './property/fuzz.test.ts';
import './integration/engine.test.ts';
import './scenarios/stress.test.ts';
import './regression/golden.test.ts';
import './performance/benchmark.test.ts';
