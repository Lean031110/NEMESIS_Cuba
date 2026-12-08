// Reexporta helpers del laboratorio y el runtime compilado en un único punto.
import strict from 'node:assert/strict';

export const assert = strict;
export { makeClient, asSqlClient, readMigrationSql, waitFor } from './pg.mjs';
export * as runtime from '../../../packages/runtime/dist/index.js';
