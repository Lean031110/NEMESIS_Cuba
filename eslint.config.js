import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * ESLint 9 (flat config) para todo el monorepo de NÉMESIS CUBA.
 * Reglas type-aware y específicas de React/Phaser llegarán con sus fases.
 */
export default tseslint.config(
  {
    // El laboratorio económico llega desde su rama validada (PR #4) con su
    // propio estilo y batería de 66 pruebas; su integración al lint es deuda
    // documentada (doc 84 §4). Se excluye hasta que se apliquen las
    // correcciones ya preparadas.
    ignores: [
      '**/dist/**',
      '**/coverage/**',
      '**/node_modules/**',
      '**/build/**',
      'tools/economy-lab/**',
      // Instantáneas históricas inmutables: conservan el estilo de su rama.
      'docs/archive/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // Scripts del laboratorio (.mjs) y configuración: entorno Node.
    files: ['**/*.mjs', 'eslint.config.js', '*.js'],
    languageOptions: { globals: globals.node },
  },
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
);
