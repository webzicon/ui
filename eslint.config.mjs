/*  ESLint flat config: lints the hand-written JavaScript only.
 *
 *  The shipped scripts (webzicon-ui.js, theme.js) and the docs scripts are
 *  classic browser scripts, not modules, and the minifier targets ES2020
 *  (build/minify.mjs), so they are parsed as ES2020 scripts: syntax newer
 *  than that is caught here instead of in a browser. The build scripts,
 *  tests and Playwright config are Node ES modules; tests also see browser
 *  globals because page.evaluate() callbacks run in the page.
 *
 *  Generated files are ignored: the per-package splits, the standalone
 *  builds, the .min files and the staged site all come from the sources
 *  linted here. */

import js from '@eslint/js';
import globals from 'globals';

export default [
  {
    ignores: [
      'node_modules/', '_site/', 'build/out/', 'test-results/', 'playwright-report/',
      'packages/', 'dist/', '**/*.min.js', 'templates/',
      /* a template with {{PLACEHOLDERS}}; the built site.js at the root is linted */
      'docs/src/site.js',
    ],
  },
  js.configs.recommended,
  {
    /* catch (e) {} with an unused e is the ES2018-safe idiom used throughout */
    rules: { 'no-unused-vars': ['error', { caughtErrors: 'none' }] },
  },
  {
    files: ['webzicon-ui.js', 'theme.js', 'docs/docs.js', 'site.js'],
    languageOptions: {
      ecmaVersion: 2020,
      sourceType: 'script',
      globals: { ...globals.browser },
    },
  },
  {
    files: ['build/**/*.mjs', 'tests/**/*.mjs', 'playwright.config.mjs', 'eslint.config.mjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.node },
    },
  },
  {
    files: ['tests/**/*.mjs'],
    languageOptions: {
      globals: { ...globals.browser, WebziconUI: 'readonly', WebziconTheme: 'readonly' },
    },
  },
];
