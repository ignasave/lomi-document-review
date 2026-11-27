import js from '@eslint/js'
import tseslint from 'typescript-eslint'

const apiAdapters = {
  group: [
    'fastify', 'fastify-*', '@fastify/**', 'drizzle-orm', 'drizzle-orm/**', 'pg', '@lomi/db/**',
    '**/infrastructure/**', '**/routes/**', '**/plugins/**', '**/schemas/**',
    '../app.ts', '../composition.ts', '../errors.ts', '../upload.ts',
  ],
  message: 'Access HTTP and persistence through the application interfaces.',
}

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/dist/**', '**/.turbo/**', 'test-results/**', '**/coverage/**'] },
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
      'no-restricted-imports': ['error', {
        patterns: [apiAdapters, { group: ['**/application/**'], message: 'Domain rules are independent of use cases.' }],
      }],
    },
  },
)
