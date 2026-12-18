// ESLint: findet Fehler und fragwürdige Stellen im Code (Linter).
// Formatierung (Einrückung, Anführungszeichen ...) macht Prettier, deshalb ist
// eslint-config-prettier am Ende: es schaltet alle Regeln ab, die sich mit Prettier beißen.
import js from '@eslint/js';
import globals from 'globals';
import prettier from 'eslint-config-prettier';

export default [
  { ignores: ['dist/', 'node_modules/', 'test-results/', 'playwright-report/'] },
  js.configs.recommended,
  {
    // Spielcode läuft im Browser
    files: ['src/**/*.js'],
    languageOptions: { globals: globals.browser },
  },
  {
    // Tests, Skripte und Konfigurationsdateien laufen in Node
    files: ['test/**/*.mjs', 'scripts/**/*.mjs', '*.config.js'],
    languageOptions: { globals: globals.node },
  },
  {
    // Browser-Tests: Code in page.evaluate() läuft im Browser und nutzt dort window.game
    files: ['e2e/**/*.js'],
    languageOptions: { globals: { ...globals.node, ...globals.browser, game: 'readonly' } },
  },
  {
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
      eqeqeq: ['error', 'always'],
      'prefer-const': 'error',
      'no-var': 'error',
    },
  },
  prettier,
];
