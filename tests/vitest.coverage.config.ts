import { defineConfig, mergeConfig } from 'vitest/config';
import workspaceConfig from '../vitest.config';

export default mergeConfig(
  workspaceConfig,
  defineConfig({
    test: {
      globalSetup: ['./tests/support/coverage-services.ts'],
      coverage: {
        provider: 'v8',
        include: ['apps/*/src/**/*.{ts,tsx}', 'packages/*/src/**/*.ts'],
        reporter: ['text', 'html', 'json-summary'],
        thresholds: { lines: 80 },
      },
    },
  }),
);
