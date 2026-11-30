import { defineConfig } from '@playwright/test';
export default defineConfig({
  globalSetup: './tests/support/e2e.ts',
  testDir: './tests/e2e',
  testMatch: '**/*.spec.ts',
  workers: 1,
  timeout: 120_000,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:5173',
    trace: 'retain-on-failure',
  },
});
