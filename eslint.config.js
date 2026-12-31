import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      'apps/api/src/core/db/tipos.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    // D4: el service worker corre en su propio entorno.
    files: ['apps/web/public/sw.js'],
    languageOptions: {
      globals: Object.fromEntries(
        ['self', 'caches', 'clients', 'fetch', 'URL', 'Response', 'Promise'].map((g) => [
          g,
          'readonly',
        ]),
      ),
    },
  },
  {
    files: [
      'db/seeds/**/*.ts',
      'db/scripts/**/*.ts',
      'apps/api/src/scripts/**/*.ts',
      'apps/api/test/**/*.ts',
    ],
    rules: { 'no-console': 'off' },
  },
);
