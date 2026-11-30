import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['**/test/**/*.test.{ts,tsx}', 'tests/**/*.test.ts'],
    server: { deps: { inline: ['@fastify/autoload'] } },
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
