import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const apiAdapters = {
  group: [
    'fastify',
    'fastify-*',
    '@fastify/**',
    'i18next',
    'drizzle-orm',
    'drizzle-orm/**',
    'pg',
    '@lomi/db/**',
    '**/infrastructure/**',
    '**/routes/**',
    '**/plugins/**',
    '**/schemas/**',
    '**/locales/**',
    '**/presenters/**',
    '../app.ts',
    '../composition.ts',
    '../errors.ts',
    '../upload.ts',
  ],
  message: 'Keep HTTP, translation, and persistence in the outer layers.',
};

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.turbo/**',
      'test-results/**',
      '**/coverage/**',
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['apps/api/src/application/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [apiAdapters] }] },
  },
  {
    files: ['apps/api/src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            apiAdapters,
            {
              group: ['**/application/**'],
              message: 'Domain rules are independent of use cases.',
            },
          ],
        },
      ],
    },
  },
);
