import { startTestStack } from './stack.ts';
import type { FullConfig } from '@playwright/test';
export default async function setup(config: FullConfig) {
  const stack = await startTestStack();
  for (const project of config.projects) project.use.baseURL = stack.web;
  process.env.E2E_BASE_URL = stack.web;
  process.env.E2E_API_URL = stack.api;
  return stack.close;
}
