import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Let Vitest resolve the TypeScript route modules imported dynamically by autoload.
    server: { deps: { inline: ['@fastify/autoload'] } },
  },
});
