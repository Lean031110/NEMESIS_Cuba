import js from '@eslint/js';
import tseslint from 'typescript-eslint';

/**
 * ESLint 9 (flat config) para todo el monorepo de NÉMESIS CUBA.
 * Reglas type-aware y específicas de React/Phaser llegarán con sus fases.
 */
export default tseslint.config(
  { ignores: ['**/dist/**', '**/coverage/**', '**/node_modules/**', '**/build/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
);
